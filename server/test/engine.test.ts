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
import { startFlow, handleButton} from "../src/engine/runner.js";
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

let cid = '';
const runFlow = async (body:any) =>{
  const f = await api(`POST`, '/api/flows', { name: 't'});
  await api('PUT', `/api/flows/${f.id}`, {active: true, ...body});
  cid = (await api('GET', '/api/sandbox/contact')).id;
  await startFlow(cid, f.id);
}
const out   = (text:string)=> q(`select payload from messages where contact_id=$1 and text=$2 order by created_at, id`, [cid, text]);
const btn = async(text:string, i=0) => (await out(text)).at(-1).payload.buttons[i].payload;
const tap = (p:string) => handleButton(cid, p);

test('double tap sends branch once: simultaneous + 2s later', async ()=>{
  await runFlow({
    "graph": {
      "nodes": [
        { "id": "start", "type": "start", "data": {} },
        { "id": "menu", "type": "message", "data": { "text": "Want the guide?", "buttons": [{ "id": "go", "label": "Send it" }] } },
        { "id": "branch", "type": "message", "data": { "text": "Here is the guide" } }
      ],
      "edges": [
        { "id": "e1", "source": "start", "target": "menu" },
        { "id": "e2", "source": "menu", "target": "branch", "sourceHandle": "btn:go" }
      ]
    }
  });
  const p = await btn('Want the guide?');
  await Promise.all([tap(p), tap(p)]);
  assert.equal((await out('Here is the guide')).length, 1, 'simultaneous duplicate');
  await sleep(2000); await tap(p)
  assert.equal((await out('Here is the guide')).length, 1, 'replay duplicate');
})

test('older buttons resumes once', async()=>{
  await runFlow({
    "graph": {
      "nodes": [
        { "id": "start", "type": "start", "data": {} },
        { "id": "a", "type": "message", "data": { "text": "Menu A", "buttons": [{ "id": "next", "label": "Next" }, { "id": "other", "label": "Other" }] } },
        { "id": "b", "type": "message", "data": { "text": "Menu B", "buttons": [{ "id": "done", "label": "Done" }] } },
        { "id": "o", "type": "message", "data": { "text": "You picked Other" } },
        { "id": "d", "type": "message", "data": { "text": "All done" } }
      ],
      "edges": [
        { "id": "e1", "source": "start", "target": "a" },
        { "id": "e2", "source": "a", "target": "b", "sourceHandle": "btn:next" },
        { "id": "e3", "source": "a", "target": "o", "sourceHandle": "btn:other" },
        { "id": "e4", "source": "b", "target": "d", "sourceHandle": "btn:done" }
      ]
    }
  });
  await tap(await btn('Menu A', 0));
  const other = await btn('Menu A', 1);
  await tap(other); await tap(other);
  assert.equal((await out('You picked Other')).length, 1, 'older button replayed');
});

test('looping button works every pass once', async ()=>{
  await runFlow({
    "graph": {
      "nodes": [
        { "id": "start", "type": "start", "data": {} },
        { "id": "menu", "type": "message", "data": { "text": "Another tip?", "buttons": [{ "id": "more", "label": "More" }] } },
        { "id": "tip", "type": "message", "data": { "text": "Here is a tip" } }
      ],
      "edges": [
        { "id": "e1", "source": "start", "target": "menu" },
        { "id": "e2", "source": "menu", "target": "tip", "sourceHandle": "btn:more" },
        { "id": "e3", "source": "tip", "target": "menu" }
      ]
    }
  });
  const p1  = await btn('Another tip?');
  await tap(p1);
  const p2  = await btn('Another tip?');
  assert.notEqual(p2, p1, 'loop need unique payload');
  await tap(p2); await tap(p1)
  assert.equal((await out('Here is a tip')).length, 2)
})