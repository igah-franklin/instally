/**
 * End-to-end: drives real conversations through the sandbox channel against
 * Postgres + Redis + the BullMQ worker. Run with `npm test` (needs DB + Redis up).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/index.js';
import { migrate, pool, q } from '../src/db/index.js';
import { startWorker } from '../src/worker.js';
import { keywordMatches } from '../src/engine/inbound.js';
import { redis } from '../src/redis.js';
import { enqueue, queue } from '../src/queue.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let worker: ReturnType<typeof startWorker>;
let token = '';

const api = async (method: string, url: string, payload?: unknown) => {
  const res = await app.inject({ method: method as any, url, payload: payload as any, headers: { authorization: `Bearer ${token}` } });
  const body = res.body ? JSON.parse(res.body) : null;
  if (res.statusCode >= 400) throw new Error(`${method} ${url} → ${res.statusCode}: ${res.body}`);
  return body;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sandboxMessages() {
  const c = await api('GET', '/api/sandbox/contact');
  if (!c) return [];
  return api('GET', `/api/contacts/${c.id}/messages`);
}

/** Wait until the conversation has at least `n` messages. */
async function waitFor(n: number, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const m = await sandboxMessages();
    if (m.length >= n) return m;
    await sleep(100);
  }
  const m = await sandboxMessages();
  assert.fail(`Expected ${n} messages, got ${m.length}: ${JSON.stringify(m.map((x: any) => [x.sender, x.text]))}`);
}

before(async () => {
  await migrate();
  app = await buildApp();
  worker = startWorker();
  const email = `test-${Date.now()}@pingwell.test`;
  await api('POST', '/api/auth/signup', { name: 'Ada Obi', email, password: 'password123' });
  // Skip the emailed code; auth.test.ts covers verification.
  await q('update users set email_verified = true where email = $1', [email]);
  token = (await api('POST', '/api/auth/login', { email, password: 'password123' })).token;
});

after(async () => {
  await worker.close();
  await queue.close();
  await app.close();
  redis.disconnect();
  await pool.end();
  setTimeout(() => process.exit(0), 200).unref();
});

test('keyword matching is whole-word and accent-insensitive', () => {
  assert.equal(keywordMatches('Hi there', ['hi']), true);
  assert.equal(keywordMatches('this is it', ['hi']), false);
  assert.equal(keywordMatches('Whats the PRICE?', ['price']), true);
  assert.equal(keywordMatches('café', ['cafe']), true);
  assert.equal(keywordMatches('price list', ['price'], 'exact'), false);
  assert.equal(keywordMatches(' Price ', ['price'], 'exact'), true);
});

test('signup creates a sandbox channel', async () => {
  const channels = await api('GET', '/api/channels');
  assert.equal(channels.length, 1);
  assert.equal(channels[0].type, 'sandbox');
  assert.equal(channels[0].credentials, undefined, 'tokens must never reach the browser');
});

test('keyword → buttons → email input with validation → tag + field → personalised reply', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Pricing' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'm1', type: 'message', data: { text: 'Hi {{first_name}}! Want the price list?', buttons: [{ id: 'yes', label: 'Yes please' }, { id: 'no', label: 'Not now' }] } },
        { id: 'ask', type: 'input', data: { question: "What's your email?", field: 'email', validate: 'email' } },
        { id: 'act', type: 'action', data: { actions: [{ type: 'add_tag', tag: 'lead' }] } },
        { id: 'm2', type: 'message', data: { text: 'Sent to {{email}} ✅' } },
        { id: 'm3', type: 'message', data: { text: 'No worries!' } },
      ],
      edges: [
        { id: 'e1', source: 'start', target: 'm1', sourceHandle: 'next' },
        { id: 'e2', source: 'm1', target: 'ask', sourceHandle: 'btn:yes' },
        { id: 'e3', source: 'm1', target: 'm3', sourceHandle: 'btn:no' },
        { id: 'e4', source: 'ask', target: 'act', sourceHandle: 'next' },
        { id: 'e5', source: 'act', target: 'm2', sourceHandle: 'next' },
      ],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'keyword', config: { keywords: ['price', 'pricing'], match: 'contains' } }]);

  await api('POST', '/api/sandbox/send', { text: "what's the price?" });
  let msgs = await waitFor(2);
  const greeting = msgs[1];
  assert.equal(greeting.sender, 'bot');
  assert.equal(greeting.text, 'Hi Ada! Want the price list?');
  assert.equal(greeting.payload.buttons.length, 2);

  // Tap "Yes please"
  const yes = greeting.payload.buttons.find((b: any) => b.label === 'Yes please');
  await api('POST', '/api/sandbox/send', { text: 'Yes please', payload: yes.payload });
  msgs = await waitFor(4);
  assert.equal(msgs[3].text, "What's your email?");

  // Invalid email gets a retry prompt, not a crash or a trigger.
  await api('POST', '/api/sandbox/send', { text: 'not an email' });
  msgs = await waitFor(6);
  assert.equal(msgs[5].text, 'Please send a valid email address.');

  await api('POST', '/api/sandbox/send', { text: 'ada@example.com' });
  msgs = await waitFor(8);
  assert.equal(msgs[7].text, 'Sent to ada@example.com ✅');

  const contact = await api('GET', '/api/sandbox/contact');
  assert.deepEqual(contact.tags, ['lead']);
  assert.equal(contact.fields.email, 'ada@example.com');

  const flows = await api('GET', '/api/flows');
  assert.equal(flows.find((f: any) => f.id === flow.id).runs, 1);
});

test('condition branches on tag, delay resumes via the queue', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Follow-up' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'c', type: 'condition', data: { kind: 'has_tag', tag: 'lead' } },
        { id: 'd', type: 'delay', data: { seconds: 1 } },
        { id: 'known', type: 'message', data: { text: 'Welcome back, lead!' } },
        { id: 'new', type: 'message', data: { text: 'Who are you?' } },
      ],
      edges: [
        { id: 'a', source: 'start', target: 'c' },
        { id: 'b', source: 'c', target: 'd', sourceHandle: 'true' },
        { id: 'c2', source: 'c', target: 'new', sourceHandle: 'false' },
        { id: 'e', source: 'd', target: 'known' },
      ],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'keyword', config: { keywords: ['followup'], match: 'exact' } }]);
  const before = (await sandboxMessages()).length;
  await api('POST', '/api/sandbox/send', { text: 'followup' });
  await sleep(400);
  assert.equal((await sandboxMessages()).length, before + 1, 'nothing sent yet while delayed');
  const msgs = await waitFor(before + 2);
  assert.equal(msgs[before + 1].text, 'Welcome back, lead!');
});

test('comment trigger replies once per person per post', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Giveaway' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'm', type: 'message', data: { text: 'Here is your link 🎁' } },
      ],
      edges: [{ id: 'e', source: 'start', target: 'm' }],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'comment', config: { keywords: ['link'], postIds: ['post1'] } }]);

  const before = (await sandboxMessages()).length;
  await api('POST', '/api/sandbox/send', { comment: { text: 'wrong post link', postId: 'other' } });
  await api('POST', '/api/sandbox/send', { comment: { text: 'send the LINK', postId: 'post1' } });
  await api('POST', '/api/sandbox/send', { comment: { text: 'link again', postId: 'post1' } });
  const msgs = await waitFor(before + 2);
  await sleep(500);
  const after = await sandboxMessages();
  assert.equal(after.length, before + 2, 'one comment logged + one DM, duplicates ignored');
  assert.equal(msgs[before + 1].text, 'Here is your link 🎁');
});

test('human takeover pauses automation; agent replies are logged', async () => {
  const c = await api('GET', '/api/sandbox/contact');
  await api('PATCH', `/api/contacts/${c.id}`, { human_takeover: true });
  const before = (await sandboxMessages()).length;
  await api('POST', '/api/sandbox/send', { text: 'price' });
  await sleep(600);
  assert.equal((await sandboxMessages()).length, before + 1, 'inbound logged, no bot reply');
  const sent = await api('POST', `/api/contacts/${c.id}/messages`, { text: 'Hi, a human here' });
  assert.equal(sent.sender, 'agent');
  await api('PATCH', `/api/contacts/${c.id}`, { human_takeover: false });
});

test('broadcast to a tag segment', async () => {
  const [sandbox] = await api('GET', '/api/channels');
  const est = await api('POST', '/api/broadcasts/estimate', { channel_id: sandbox.id, tags: ['lead'], only_recent: true });
  assert.equal(est.count, 1);
  const none = await api('POST', '/api/broadcasts/estimate', { channel_id: sandbox.id, tags: ['vip'] });
  assert.equal(none.count, 0);

  const b = await api('POST', '/api/broadcasts', { name: 'Promo', channel_id: sandbox.id, text: 'Sale ends tonight, {{first_name}}!', tags: ['lead'] });
  const before = (await sandboxMessages()).length;
  await api('POST', `/api/broadcasts/${b.id}/send`);
  const msgs = await waitFor(before + 1);
  assert.equal(msgs[before].text, 'Sale ends tonight, Ada!');
  await sleep(300);
  const [row] = await q('select status, sent, total from broadcasts where id = $1', [b.id]);
  assert.deepEqual(row, { status: 'sent', sent: 1, total: 1 });
});

test('test-chat contacts stay out of stats and the contact list', async () => {
  const s = await api('GET', '/api/stats');
  assert.equal(s.contacts, 0);
  assert.equal(s.inbound_7d, 0);
  assert.equal(s.daily.length, 14);
  assert.equal((await api('GET', '/api/contacts')).total, 0);
  const [sandbox] = await api('GET', '/api/channels');
  assert.equal((await api('GET', `/api/contacts?channel=${sandbox.id}`)).total, 1, 'still reachable when asked for explicitly');
});

// ─── Button taps: one branch per tap ───────────────────
// NARRATION: "I am at the bottom of server/test/engine.test.ts, right below the closing brace of the test-chat
//   contacts test at line 226, so the new contacts created by these tests do not affect the contact-count assertion
//   earlier in the file. First I am adding five small helper functions—inbound, botMessages, settle, count, and
//   buttonsOf—that push messages directly onto the BullMQ pingwell queue via enqueue, just like real webhooks do.
//   Using enqueue lets two taps land on two of the 8 worker slots at the exact same moment and bypasses the test
//   chat's 60-per-minute rate limit, while each test contact gets a unique externalId and its own flow_runs row."

/** A contact's message, as the worker delivers it from the webhook queue. */
async function inbound(externalId: string, text: string, payload?: string) {
  const sandbox = (await api('GET', '/api/channels')).find((c: any) => c.type === 'sandbox');
  await enqueue({ kind: 'inbound', event: { kind: 'message', channelId: sandbox.id, externalId, text, payload } });
}

/** Everything the bot has sent to one contact, oldest first. */
async function botMessages(externalId: string): Promise<{ text: string; payload: any }[]> {
  return q(
    `select m.text, m.payload from messages m join contacts c on c.id = m.contact_id
     where c.external_id = $1 and m.direction = 'out' order by m.created_at, m.id`,
    [externalId],
  );
}

/** Wait until `check` passes, then a little longer so any duplicate has time to arrive too. */
async function settle(check: () => Promise<boolean>, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end && !(await check())) await sleep(100);
  await sleep(800);
}

const count = (msgs: { text: string }[], text: string) => msgs.filter((m) => m.text === text).length;
const buttonsOf = (msg: { payload: any }) => Object.fromEntries(msg.payload.buttons.map((b: any) => [b.label, b.payload]));

test('a tapped button sends its branch once: 20 simultaneous pairs, then a repeat 2 s later', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Burst' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'menu', type: 'message', data: { text: 'Want the guide?', buttons: [{ id: 'go', label: 'Send it' }] } },
        { id: 'branch', type: 'message', data: { text: 'Here is the guide' } },
      ],
      edges: [
        { id: 'e1', source: 'start', target: 'menu' },
        { id: 'e2', source: 'menu', target: 'branch', sourceHandle: 'btn:go' },
      ],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'keyword', config: { keywords: ['burst'], match: 'exact' } }]);

  const ids = Array.from({ length: 20 }, (_, i) => `pair-${Date.now()}-${i}`);
  await Promise.all(ids.map((id) => inbound(id, 'burst')));
  await settle(async () => (await Promise.all(ids.map(botMessages))).every((m) => m.length >= 1));
  const payloads = await Promise.all(ids.map(async (id) => buttonsOf((await botMessages(id))[0])['Send it']));

  // NARRATION: "Inside the first new test in server/test/engine.test.ts, after 20 contacts each receive the 'Want the
  //   guide?' menu, I am firing the simultaneous gap-0 burst using Promise.all and ids.flatMap to enqueue two
  //   identical 'Send it' taps per contact—40 jobs at once across the 8 worker slots—to reproduce the concurrency race.
  //   Then I wait with settle and loop over all 20 contact IDs asserting count of 'Here is the guide' equals 1."
  await Promise.all(ids.flatMap((id, i) => [inbound(id, 'Send it', payloads[i]), inbound(id, 'Send it', payloads[i])]));
  await settle(async () => (await Promise.all(ids.map(botMessages))).every((m) => count(m, 'Here is the guide') >= 1));
  for (const id of ids) assert.equal(count(await botMessages(id), 'Here is the guide'), 1, `${id}: simultaneous pair sent the branch twice`);

  // NARRATION: "Still inside the first new test in server/test/engine.test.ts, I am now typing await sleep(2000) to
  //   wait two full seconds after the first taps finished, then enqueuing the exact same 'Send it' payload once more
  //   for all 20 contacts. No concurrency is involved after two seconds, so this checks the unguarded replay case and
  //   asserts every contact still has exactly 1 copy of 'Here is the guide'."
  await sleep(2000);
  await Promise.all(ids.map((id, i) => inbound(id, 'Send it', payloads[i])));
  await settle(async () => false, 1200);
  for (const id of ids) assert.equal(count(await botMessages(id), 'Here is the guide'), 1, `${id}: a repeat 2 s later sent the branch again`);
});

test('an older button still resumes its branch, once', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Older' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'a', type: 'message', data: { text: 'Menu A', buttons: [{ id: 'next', label: 'Next' }, { id: 'other', label: 'Other' }] } },
        { id: 'b', type: 'message', data: { text: 'Menu B', buttons: [{ id: 'done', label: 'Done' }] } },
        { id: 'o', type: 'message', data: { text: 'You picked Other' } },
        { id: 'd', type: 'message', data: { text: 'All done' } },
      ],
      edges: [
        { id: 'e1', source: 'start', target: 'a' },
        { id: 'e2', source: 'a', target: 'b', sourceHandle: 'btn:next' },
        { id: 'e3', source: 'a', target: 'o', sourceHandle: 'btn:other' },
        { id: 'e4', source: 'b', target: 'd', sourceHandle: 'btn:done' },
      ],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'keyword', config: { keywords: ['older'], match: 'exact' } }]);

  const id = `older-${Date.now()}`;
  await inbound(id, 'older');
  await settle(async () => count(await botMessages(id), 'Menu A') === 1);
  const menuA = buttonsOf((await botMessages(id))[0]);

  await inbound(id, 'Next', menuA.Next);
  await settle(async () => count(await botMessages(id), 'Menu B') === 1);

  // NARRATION: "Inside the second new test, 'an older button still resumes its branch, once', in
  //   server/test/engine.test.ts, the contact has already tapped Next on Menu A and moved the run forward to Menu B.
  //   Now I am calling inbound with menuA.Other to tap the older Other button on Menu A, then waiting with settle until
  //   'You picked Other' arrives once. This proves why checking status = waiting_button on the current node would fail:
  //   it would wrongly drop valid taps on older messages."
  await inbound(id, 'Other', menuA.Other);
  await settle(async () => count(await botMessages(id), 'You picked Other') === 1);

  // NARRATION: "Right below the older Other tap in server/test/engine.test.ts, I am tapping menuA.Other and
  //   menuA.Next a second time, waiting with settle, and asserting that 'You picked Other' and 'Menu B' each still have
  //   a count of 1 so an older button resumes its branch once and never replays."
  await inbound(id, 'Other', menuA.Other);
  await inbound(id, 'Next', menuA.Next);
  await settle(async () => false, 1500);
  const msgs = await botMessages(id);
  assert.equal(count(msgs, 'You picked Other'), 1, 'older button replayed');
  assert.equal(count(msgs, 'Menu B'), 1, 'first button replayed');
});

test('a looping button works on every pass, and each pass only once', async () => {
  const flow = await api('POST', '/api/flows', { name: 'Loop' });
  await api('PUT', `/api/flows/${flow.id}`, {
    active: true,
    graph: {
      nodes: [
        { id: 'start', type: 'start', data: {} },
        { id: 'menu', type: 'message', data: { text: 'Another tip?', buttons: [{ id: 'more', label: 'More' }] } },
        { id: 'tip', type: 'message', data: { text: 'Here is a tip' } },
      ],
      edges: [
        { id: 'e1', source: 'start', target: 'menu' },
        { id: 'e2', source: 'menu', target: 'tip', sourceHandle: 'btn:more' },
        { id: 'e3', source: 'tip', target: 'menu' }, // back to the same menu: a loop
      ],
    },
  });
  await api('PUT', `/api/flows/${flow.id}/triggers`, [{ type: 'keyword', config: { keywords: ['loopy'], match: 'exact' } }]);

  const id = `loop-${Date.now()}`;
  await inbound(id, 'loopy');
  await settle(async () => count(await botMessages(id), 'Another tip?') === 1);
  const pass1 = buttonsOf((await botMessages(id)).filter((m) => m.text === 'Another tip?')[0]).More;

  await inbound(id, 'More', pass1);
  await settle(async () => count(await botMessages(id), 'Another tip?') === 2);
  const pass2 = buttonsOf((await botMessages(id)).filter((m) => m.text === 'Another tip?')[1]).More;
  // NARRATION: "Inside the third new test, 'a looping button works on every pass, and each pass only once', in
  //   server/test/engine.test.ts, tapping More sends 'Here is a tip' and loops back to the same 'Another tip?' menu.
  //   I am capturing the More button payload from the first display as pass1 and from the second display as pass2, then
  //   writing assert.notEqual(pass2, pass1) because both passes share the same run, node, and button and must carry
  //   different display numbers—otherwise a bare-payload key would block the second pass of the loop."
  assert.notEqual(pass2, pass1, 'each pass of the loop needs its own payload');

  await inbound(id, 'More', pass2);
  await settle(async () => count(await botMessages(id), 'Here is a tip') === 2);

  // NARRATION: "At the end of the looping-button test in server/test/engine.test.ts, after pass2 produces the second
  //   'Here is a tip' message, I am re-tapping pass1—the button from the first pass—waiting with settle, and asserting
  //   that 'Here is a tip' stays at 2 so an already-used pass stays claimed forever."
  await inbound(id, 'More', pass1);
  await settle(async () => false, 1500);
  assert.equal(count(await botMessages(id), 'Here is a tip'), 2);
});
