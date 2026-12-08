/**
 * tap-burst: fires pairs of identical button taps at the app's BullMQ queue and counts how many
 * copies of the branch each pair produced. It measures the bug; it contains no fix.
 *
 *   npx tsx recording/tap-burst.ts --gap 0            # both taps of each pair at the same moment
 *   npx tsx recording/tap-burst.ts --gap 2000         # second tap 2 s after the first
 *   options: --pairs 20  --email you@example.com  --out recording/logs/before-gap0.txt  --with-worker
 *
 * The app (npm run dev, which runs the worker in-process) must be running, unless you pass
 * --with-worker, which starts a worker inside this script instead (don't use both: that is 16 slots).
 * Taps go on the queue exactly as a webhook would send them, so two taps can land on two worker slots
 * at once, which a real chat can't do on demand. Each pair uses its own contact, so its own run.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { one, pool, q } from '../server/src/db/index.js';
import { enqueue, queue } from '../server/src/queue.js';
import { redis } from '../server/src/redis.js';

const args = process.argv.slice(2);
const opt = (name: string, d?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : d;
};
const GAP = Number(opt('gap', '0'));
const PAIRS = Number(opt('pairs', '20'));
const EMAIL = opt('email');
const OUT = opt('out');
const WITH_WORKER = args.includes('--with-worker');

const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lines: string[] = [];
const log = (s = '') => {
  console.log(s);
  lines.push(s);
};

type FlowDef = { name: string; keyword: string; graph: unknown };

async function workspace() {
  const ws = EMAIL
    ? await one<{ id: string }>('select workspace_id as id from users where email = $1', [EMAIL])
    : await one<{ id: string }>(
        `select w.id from workspaces w join channels c on c.workspace_id = w.id and c.type = 'sandbox'
         order by w.created_at desc limit 1`,
      );
  if (!ws) throw new Error(EMAIL ? `No user ${EMAIL}` : 'No workspace yet: sign up in the dashboard first');
  const ch = await one<{ id: string }>(`select id from channels where workspace_id = $1 and type = 'sandbox'`, [ws.id]);
  return { workspaceId: ws.id, channelId: ch!.id };
}

/** Install (or refresh) the test flows, each active with an exact keyword trigger. */
async function setup(workspaceId: string) {
  const { flows } = JSON.parse(await readFile(path.join(here, 'test-flows.json'), 'utf8')) as { flows: FlowDef[] };
  for (const f of flows) {
    let flow = await one<{ id: string }>('select id from flows where workspace_id = $1 and name = $2', [workspaceId, f.name]);
    if (flow) await q('update flows set graph = $2, active = true, updated_at = now() where id = $1', [flow.id, f.graph]);
    else [flow] = await q('insert into flows (workspace_id, name, graph, active) values ($1,$2,$3,true) returning id', [workspaceId, f.name, f.graph]);
    await q('delete from triggers where flow_id = $1', [flow!.id]);
    await q(`insert into triggers (workspace_id, flow_id, type, config) values ($1,$2,'keyword',$3)`, [
      workspaceId,
      flow!.id,
      { keywords: [f.keyword], match: 'exact' },
    ]);
  }
}

const tap = (channelId: string, externalId: string, text: string, payload?: string) =>
  enqueue({ kind: 'inbound', event: { kind: 'message', channelId, externalId, text, payload } });

async function botMessages(externalId: string) {
  return q<{ text: string; payload: any; created_at: string }>(
    `select m.text, m.payload, m.created_at from messages m join contacts c on c.id = m.contact_id
     where c.external_id = $1 and m.direction = 'out' order by m.created_at, m.id`,
    [externalId],
  );
}

async function main() {
  const worker = WITH_WORKER ? (await import('../server/src/worker.js')).startWorker() : null;
  const { workspaceId, channelId } = await workspace();
  await setup(workspaceId);
  if (args.includes('--setup')) {
    log('Test flows installed: keywords burst, older, loopy.');
    return worker?.close();
  }

  const tag = Date.now().toString(36);
  const contacts = Array.from({ length: PAIRS }, (_, i) => `burst-${tag}-${String(i + 1).padStart(2, '0')}`);
  log(`tap-burst  pairs=${PAIRS}  gap=${GAP}ms  started=${new Date().toISOString()}`);

  // 1. Each contact types the keyword and gets the menu.
  await Promise.all(contacts.map((c) => tap(channelId, c, 'burst')));
  const payloads: string[] = [];
  const end = Date.now() + 20000;
  for (const c of contacts) {
    let menu;
    while (!(menu = (await botMessages(c)).find((m) => m.text === 'Want the guide?')) && Date.now() < end) await sleep(100);
    if (!menu) throw new Error(`${c} never got the menu: is the app (worker) running?`);
    payloads.push(menu.payload.buttons[0].payload);
  }

  // 2. Every pair taps the same button twice, GAP ms apart. All pairs run at once.
  await Promise.all(
    contacts.map(async (c, i) => {
      await tap(channelId, c, 'Send it', payloads[i]);
      if (GAP) await sleep(GAP);
      await tap(channelId, c, 'Send it', payloads[i]);
    }),
  );

  // 3. Let the queue drain, then count branch copies per pair.
  await sleep(GAP + 3000);
  let dupes = 0;
  log('');
  log('pair  contact                        copies  result');
  for (const [i, c] of contacts.entries()) {
    const copies = (await botMessages(c)).filter((m) => m.text === 'Here is the guide').length;
    if (copies !== 1) dupes++;
    log(`${String(i + 1).padStart(4)}  ${c.padEnd(30)} ${String(copies).padStart(6)}  ${copies === 1 ? 'ok' : copies > 1 ? 'DUPLICATE' : 'MISSING'}`);
  }
  log('');
  log(`gap=${GAP}ms: ${dupes}/${PAIRS} pairs did not produce exactly one copy of the branch`);
  log(`payload sample: ${payloads[0]} (${Buffer.byteLength(payloads[0])} bytes)`);

  if (OUT) {
    await mkdir(path.dirname(path.resolve(OUT)), { recursive: true });
    await writeFile(path.resolve(OUT), lines.join('\n') + '\n');
  }
  await worker?.close();
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await queue.close();
    redis.disconnect();
    await pool.end();
    setTimeout(() => process.exit(), 200).unref();
  });
