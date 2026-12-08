/** Webhook parsing for Meta (Messenger + Instagram) and Telegram, using payload shapes from their docs. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { parseMetaWebhook, verifyMetaSignature } from '../src/channels/meta.js';
import { parseTelegramUpdate } from '../src/channels/telegram.js';
import { config } from '../src/config.js';
import { buttonPayload, parseButtonPayload } from '../src/engine/runner.js';
import { queue } from '../src/queue.js';
import { redis } from '../src/redis.js';
import { pool } from '../src/db/index.js';

after(async () => {
  await queue.close();
  redis.disconnect();
  await pool.end();
});

test('Messenger: text, quick reply, postback; echoes ignored', () => {
  const ev = parseMetaWebhook({
    object: 'page',
    entry: [
      {
        id: 'PAGE1',
        messaging: [
          { sender: { id: 'U1' }, recipient: { id: 'PAGE1' }, message: { mid: 'm1', text: 'hello' } },
          { sender: { id: 'U1' }, recipient: { id: 'PAGE1' }, message: { mid: 'm2', text: 'Yes', quick_reply: { payload: 'pw:r:n:b' } } },
          { sender: { id: 'U2' }, recipient: { id: 'PAGE1' }, postback: { title: 'Start', payload: 'GET_STARTED' } },
          { sender: { id: 'PAGE1' }, recipient: { id: 'U1' }, message: { mid: 'm3', text: 'bot msg', is_echo: true } },
        ],
      },
    ],
  });
  assert.equal(ev.length, 3);
  assert.deepEqual(ev[0], { kind: 'message', platform: 'messenger', accountId: 'PAGE1', userId: 'U1', text: 'hello', payload: undefined });
  assert.equal((ev[1] as any).payload, 'pw:r:n:b');
  assert.equal((ev[2] as any).payload, 'GET_STARTED');
});

test('Messenger: page post comments; own comments ignored', () => {
  const ev = parseMetaWebhook({
    object: 'page',
    entry: [
      {
        id: 'PAGE1',
        changes: [
          { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'C1', post_id: 'PAGE1_P9', from: { id: 'U5', name: 'Tobi' }, message: 'info pls' } },
          { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'C2', post_id: 'PAGE1_P9', from: { id: 'PAGE1', name: 'Us' }, message: 'thanks' } },
          { field: 'feed', value: { item: 'reaction', verb: 'add', from: { id: 'U6' } } },
        ],
      },
    ],
  });
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0], { kind: 'comment', platform: 'messenger', accountId: 'PAGE1', userId: 'U5', userName: 'Tobi', commentId: 'C1', postId: 'PAGE1_P9', text: 'info pls' });
});

test('Instagram: DMs and comments', () => {
  const ev = parseMetaWebhook({
    object: 'instagram',
    entry: [
      {
        id: 'IG1',
        messaging: [{ sender: { id: 'IGSID7' }, recipient: { id: 'IG1' }, message: { mid: 'x', attachments: [{ type: 'image' }] } }],
        changes: [{ field: 'comments', value: { id: 'CM1', text: 'LINK', from: { id: 'IGSID8', username: 'kemi' }, media: { id: 'MEDIA1' } } }],
      },
    ],
  });
  assert.equal(ev.length, 2);
  assert.equal((ev[0] as any).text, '[image]');
  assert.deepEqual(ev[1], { kind: 'comment', platform: 'instagram', accountId: 'IG1', userId: 'IGSID8', userName: 'kemi', commentId: 'CM1', postId: 'MEDIA1', text: 'LINK' });
});

test('Unknown objects are ignored', () => {
  assert.deepEqual(parseMetaWebhook({ object: 'whatsapp_business_account', entry: [] }), []);
});

test('Meta signature check', () => {
  const prev = config.meta.appSecret;
  config.meta.appSecret = 'secret123';
  const body = JSON.stringify({ object: 'page' });
  const sig = 'sha256=' + crypto.createHmac('sha256', 'secret123').update(body).digest('hex');
  assert.equal(verifyMetaSignature(body, sig), true);
  assert.equal(verifyMetaSignature(body + ' ', sig), false);
  assert.equal(verifyMetaSignature(body, undefined), false);
  config.meta.appSecret = prev;
});

test('Telegram: private messages and button taps; groups ignored', () => {
  const msg = parseTelegramUpdate({
    update_id: 1,
    message: { message_id: 5, chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Chidi', last_name: 'Eze', username: 'chidi' }, text: '/start' },
  });
  assert.deepEqual(msg.inbound, { externalId: '42', name: 'Chidi Eze', username: 'chidi', text: '/start' });

  const tap = parseTelegramUpdate({
    update_id: 2,
    callback_query: { id: 'cb1', from: { id: 42, first_name: 'Chidi' }, message: { chat: { id: 42, type: 'private' } }, data: 'pw:r:n:b' },
  });
  assert.equal(tap.callbackId, 'cb1');
  assert.equal(tap.inbound?.payload, 'pw:r:n:b');

  assert.deepEqual(parseTelegramUpdate({ update_id: 3, message: { chat: { id: -100, type: 'group' }, text: 'hi' } }), {});
});

test('Button payloads fit Telegram’s 64-byte callback limit', () => {
  // NARRATION: "I am in server/test/channels.test.ts inside the test 'Button payloads fit Telegram's 64-byte callback
  //   limit' at line 107. I am updating the buttonPayload call to pass 36 ** 6 - 1 as the fourth shown argument—the
  //   largest number that fits in six base-36 digits, which formats as 'zzzzzz'. Next I am keeping the 64-byte length
  //   assertion and adding assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz') to prove that even
  //   at the worst-case display number the payload is exactly 64 bytes and Telegram will never truncate the display
  //   number."
  const p = buttonPayload(crypto.randomUUID(), 'n_abc123', 'b_xyz789', 36 ** 6 - 1);
  assert.ok(Buffer.byteLength(p) <= 64, `${p.length} bytes`);
  assert.deepEqual(parseButtonPayload(p)?.nodeId, 'n_abc123');
  assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');
  // NARRATION: "On the next line in server/test/channels.test.ts, I am adding assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey,
  //   'n:b') to verify backward compatibility so legacy four-part button payloads already sitting in customer chats
  //   still parse and get claimed using nodeId colon buttonId."
  assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');
  assert.equal(parseButtonPayload('GET_STARTED'), null);
});
