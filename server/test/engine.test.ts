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
import {handleButton as tap } from "../src/engine/runner.js";
import data from '../../recording/test-flows.json' with { type: 'json'}
import { redis } from '../src/redis.js';
import { queue } from '../src/queue.js';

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

async function sandboxMessages(text?: string) {
  const c = await api('GET', '/api/sandbox/contact');
  if (!c) return [];
  const msgs = await api('GET', `/api/contacts/${c.id}/messages`);
  return text ? msgs.filter((m: any) => m.text === text) : msgs;
}

async function getButton(text: string, index = 0) {
  const msgs = await sandboxMessages(text);
  return msgs.at(-1).payload.buttons[index].payload as string;
}

async function createFlow(name: string, body: { graph: any }, triggers?: any[]) {
  const flow = await api('POST', '/api/flows', { name });
  await api('PUT', `/api/flows/${flow.id}`, { active: true, ...body });
  if (triggers) await api('PUT', `/api/flows/${flow.id}/triggers`, triggers);
  return flow;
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
  const flow = await createFlow(
    'Pricing',
    {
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
    },
    [{ type: 'keyword', config: { keywords: ['price', 'pricing'], match: 'contains' } }],
  );

  await api('POST', '/api/sandbox/send', { text: "what's the price?" });
  let msgs = await waitFor(2);
  const greeting = msgs[1];
  assert.equal(greeting.sender, 'bot');
  assert.equal(greeting.text, 'Hi Ada! Want the price list?');
  assert.equal(greeting.payload.buttons.length, 2);

  // Tap "Yes please"
  const yes = await getButton('Hi Ada! Want the price list?', 0);
  await api('POST', '/api/sandbox/send', { text: 'Yes please', payload: yes });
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
  await createFlow(
    'Follow-up',
    {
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
    },
    [{ type: 'keyword', config: { keywords: ['followup'], match: 'exact' } }],
  );
  const before = (await sandboxMessages()).length;
  await api('POST', '/api/sandbox/send', { text: 'followup' });
  await sleep(400);
  assert.equal((await sandboxMessages()).length, before + 1, 'nothing sent yet while delayed');
  const msgs = await waitFor(before + 2);
  assert.equal(msgs[before + 1].text, 'Welcome back, lead!');
});

test('comment trigger replies once per person per post', async () => {
  await createFlow(
    'Giveaway',
    {
      graph: {
        nodes: [
          { id: 'start', type: 'start', data: {} },
          { id: 'm', type: 'message', data: { text: 'Here is your link 🎁' } },
        ],
        edges: [{ id: 'e', source: 'start', target: 'm' }],
      },
    },
    [{ type: 'comment', config: { keywords: ['link'], postIds: ['post1'] } }],
  );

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

const run = async (i:number) => (await api('POST', '/api/sandbox/run', { flowId: (await createFlow('t', data.flows[i])).id})).contactId;
const chk = async (t:string, n=1)=> assert.equal((await sandboxMessages(t)).length, n);

test('double tap', async () => {
  const c = await run(0), p =await getButton('Want the guide?');
  await Promise.all([tap(c, p), tap(c, p)]);
  await chk('Here is the guide');
  await sleep(2000); await tap(c, p);
  await chk('Here is the guide');
});

test('older button', async ()=>{
  const c = await run(1), p= await getButton('Menu A', 1);
  await tap(c, await getButton('Menu A', 0));
  await tap(c, p); await tap(c, p);
  await chk('You picked Other');
});

test('looping menu', async ()=>{
  const c = await run(2), p1 =await getButton('Another tip?');
  await tap(c, p1);
  const p2 = await getButton('Another tip?');
  assert.notEqual(p2, p1);
  await tap(c, p2); await tap(c, p1)
  await chk('Here is a tip', 2)
})






