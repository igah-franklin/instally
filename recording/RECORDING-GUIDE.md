# Recording guide: "a button tapped twice sends its branch twice"

This is your click-by-click, word-for-word script for a **25–35 minute** recording (comfortably inside the **15–45 minute** target). It follows your exact **Topology** in order with zero extra app switches, includes only what you actually do on camera, and provides **every single code block formatted exactly as it goes in the WebStorm editor**.

> **Topology:** `WebStorm (LOOKUP)` → `Redis Insight (LOOKUP)` → `DataGrip (LOOKUP)` → `WebStorm (CREATE)` → `WebStorm (MODIFY)` → `WebStorm (LOOKUP)`

---

## Narration & Pacing Rules (Read Before Recording)

Every action on screen must narrate the **Three W's** so a listener with their eyes closed could follow along:

1. **WHAT** you are doing — moving your cursor, clicking, scrolling, switching apps, copying/pasting, typing a command, typing code, or reading output.
2. **WHERE** it is on the screen — the exact app, dock/window region, panel/toolbar/tab/menu name, neighboring control, and (in code) the exact file path and line number.
3. **WHY** you are doing it — the purpose of every sub-goal, workflow step, and non-obvious click or line of code.

**Strict habits to keep timing right (25–35 min) and pass QA:**
- **Never type `// NARRATION:` comments on camera.** Those are spoken cues only—typing only the clean production/test code shown in the code blocks below keeps your total code edits super lean and avoids cleanup later.
- **Never use vague pointer words** like *"here"*, *"this"*, *"that"*, *"this button"*, *"this menu"*, or *"this line"*. Name the exact control, tab, file, column, value, or line number instead.
- **In code**, always name the file, the line number your cursor is on, the key code/SQL you are typing or pasting, and why it matters—no need to spell out every curly brace or semicolon.
- **Copy the 3 flow JSON graphs from `recording/test-flows.json` (Option A)** during Stage 4 while typing the helpers and test assertions live. That is a realistic developer workflow, prevents JSON typos, and keeps Stage 4 around ~7–8 minutes.
- **Never leave long silences.** Whenever a command, test suite, server restart, or query is running, read the **"While waiting, say:"** lines out loud.

---

## Target Time Budget (~25–32 min total)

| Stage | Activity | Target |
|---|---|---|
| **Stage 1** — WebStorm (`LOOKUP`) | Read `BUG-REPORT.md`, `npm test`, `tap-burst` (`gap 0` + `gap 2000`), inspect `runner.ts` & `worker.ts` | ~5–6 min |
| **Stage 2** — Redis Insight (`LOOKUP`) | Inspect `--gap 0` pair + `--gap 2000` pair (`data`, `processedOn`, `finishedOn`) | ~2–3 min |
| **Stage 3** — DataGrip (`LOOKUP`) | Run Queries A, B, C + explain the 4 key candidates | ~3–4 min |
| **Stage 4** — WebStorm (`CREATE`) | Add 5 tiny helpers + 3 tests in `engine.test.ts` (~32 typed lines + pasting 3 graphs from `test-flows.json`) + failing `npm test` | ~3–4 min |
| **Stage 5** — WebStorm (`MODIFY`) | Edit `schema.sql` (+ restart dev), `runner.ts`, `channels.test.ts`, post-fix `tap-burst`, save `ROOT-CAUSE.md` | ~8–9 min |
| **Stage 6** — WebStorm (`LOOKUP`) + Epilogue | Final `npm test` (23/23), `npm run typecheck`, `worker.ts` L35, 2.5–3 min Epilogue | ~4–5 min |

---

## 0. The files

### Files the fix changes (final output 1)

| # | File | What changes | How to open it in WebStorm |
|---|------|--------------|----------------------------|
| 1 | `server/src/db/schema.sql` | Two new columns on `flow_runs`: `buttons_shown` and `taps_claimed` | ⇧⌘O → type `schema.sql` → ⌘L → line number |
| 2 | `server/src/engine/runner.ts` | Payload gets a base-36 display number, each display is counted, and each tap is claimed atomically | ⇧⌘O → type `runner.ts` |
| 3 | `server/test/channels.test.ts` | The 64-byte Telegram limit test covers worst-case `36 ** 6 - 1` (`zzzzzz`) and legacy 4-part payloads | ⇧⌘O → type `channels.test.ts` |
| 4 | `server/test/engine.test.ts` | Three new tests: 20 simultaneous pairs + 2 s repeat, older button, and looping button | ⇧⌘O → type `engine.test.ts` |

Nothing else in `server/` or `web/` changes. The worker stays at `concurrency: 8` (`server/src/worker.ts`, line 35).

### Recording files (in `recording/`, not part of the app)

| File | Role |
|------|------|
| `recording/tap-burst.ts` | **Input 3.** Fires 20 tap pairs at the BullMQ queue with a set gap and counts copies of the branch per pair. Contains no fix. |
| `recording/test-flows.json` | **Input 4.** The three test flow graphs (`Tap burst`, `Older button`, `Looping menu`). Used by `--setup` and copied into `engine.test.ts` in Stage 4. |
| `recording/BUG-REPORT.md` | **Input 2.** The backend lead's bug report. |
| `recording/ROOT-CAUSE.md` | **Final output 2.** The root-cause note. Updated with your measured numbers in Stage 5. |
| `recording/logs/reference-*.txt` | Reference measured runs so you know what to expect. Your on-camera logs are **final output 3**. |
| `recording/fix.patch` | Complete fix as a patch backup. |

---

## 1. Before you press record

1. **Reset the four app files to the buggy state (keeping the fix backed up in `recording/fix.patch`):**
   - If the fix is committed: `git apply -R recording/fix.patch` (or confirm `grep taps_claimed server/src/engine/runner.ts` returns nothing).
   - If uncommitted: `git stash push -m "duplicate-tap fix" -- server/src server/test`.
2. **Make sure ONLY this project's Postgres (`:5433`) and Redis (`:6379`) containers are running:** `docker compose up -d` (and confirm `.env` points `DATABASE_URL` to `localhost:5433` and `REDIS_URL` to `localhost:6379`).
3. **Start the app** in WebStorm's **first Terminal tab**: `npm run dev`. Keep a **second Terminal tab** right next to it for `npm test`, `tap-burst.ts`, and `npm run typecheck`.
4. If the database has no account yet, sign up once in the dashboard (`http://localhost:3000`), then close/minimize the browser—you will not need the browser during recording.
5. **Install the test flows:** `npx tsx recording/tap-burst.ts --setup`.
6. **Redis Insight:** connect to `127.0.0.1:6379`, set the filter box to **`bull:pingwell:[0-9]*`**, select **`Hash`** (or **`All Key Types`**), and widen the **`Value`** column slightly so `data`, `processedOn`, and `finishedOn` are readable.
7. **DataGrip:** connect to `pingwell@localhost` (port `5433`), open a Query Console containing the three queries in Section 8, and (recommended) set **Customize → When inside statement → Smallest statement** so clicking `▶` runs the single query under your cursor immediately with no popup.
8. **WebStorm:** open the repo and open tabs along the top editor tab bar in left-to-right order:
   1. `schema.sql`
   2. `runner.ts`
   3. `channels.test.ts`
   4. `engine.test.ts`
   5. `test-flows.json` *(so you can copy the 3 flow graphs in Stage 4)*
   6. `BUG-REPORT.md` *(active tab when you start recording)*

> If you run `npm test` against a **brand-new, empty** database, run `npm run migrate:dev -w server` once first to avoid the pre-existing `create extension pgcrypto` race.

---

## 2. Stage 1 — WebStorm (`LOOKUP`): Reproduce & Diagnose

### Step 1.1: Open the session and read `recording/BUG-REPORT.md`
- **Where:** WebStorm main editor pane, `recording/BUG-REPORT.md` tab.
- **Do:** Scroll gently down lines 1–21 of `recording/BUG-REPORT.md`.
- **Say:**
  > "Hello, I am starting inside **WebStorm** with the `recording/BUG-REPORT.md` tab open in the main editor pane so I can review the backend lead's bug report before touching any code. Reading lines 5 through 21 of `recording/BUG-REPORT.md`, when a contact taps a flow button twice in our Fastify and TypeScript DM automation app, every message in that button's branch is sent twice. My goal is to reproduce the bug, determine from evidence whether it is a concurrency race or an unguarded replay, decide which key makes a tap unique, write failing tests first, implement the fix in WebStorm while keeping older buttons working, looping menus working on every pass, Telegram payloads within 64 bytes, and worker concurrency at 8, and deliver the verified fix with a root-cause note in `recording/ROOT-CAUSE.md`."

### Step 1.2: Run the baseline test suite (`npm test`)
- **Where:** WebStorm bottom **Terminal** tool window, second tab (next to the `npm run dev` tab).
- **Do:** Click inside the second Terminal tab, type `npm test`, and press Enter.
- **Say:**
  > "Now I am moving my cursor down to the bottom of **WebStorm** and clicking inside the second tab of the **Terminal** tool window, to the right of the running `npm run dev` tab. I am typing `npm test` and pressing Enter to check our starting baseline."
- **While waiting, say:**
  > "While `npm test` runs in the bottom WebStorm Terminal pane, Node is executing `auth.test.ts`, `channels.test.ts`, and `engine.test.ts` against Postgres, Redis, and the BullMQ worker."
- **When output finishes (20 pass), say:**
  > "Looking at the summary at the bottom of the WebStorm Terminal tool window, all 20 existing tests pass—5 in `auth.test.ts`, 7 in `channels.test.ts`, and 8 in `engine.test.ts`. Everything passes only because the existing suite never taps the same button twice."

### Step 1.3: Reproduce simultaneous double-taps (`--gap 0`)
- **Where:** WebStorm bottom **Terminal** tool window (same command tab).
- **Do:** Type and run:
  ```bash
  npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt
  ```
- **Say:**
  > "Still inside the second **Terminal** tab at the bottom of WebStorm, I am running `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt`. Passing `--gap 0` triggers the `Tap burst` flow for 20 contacts and fires two identical `Send it` taps per contact at the exact same millisecond onto the BullMQ queue, saving our before-fix log to `recording/logs/before-gap0.txt`."
- **While waiting, say:**
  > "While `recording/tap-burst.ts` runs in the Terminal pane, the script is sending `burst` for all 20 contacts, enqueuing 40 simultaneous button-tap jobs onto the `pingwell` BullMQ queue across our 8 worker slots, and waiting three seconds for the queue to drain before counting copies of `Here is the guide`."
- **When output finishes (`20/20` DUPLICATE), say:**
  > "Looking at the table in the WebStorm Terminal tool window, every pair from 1 through 20 shows `2` in the `copies` column and `DUPLICATE` in the `result` column, ending with `gap=0ms: 20/20 pairs did not produce exactly one copy of the branch`. Notice the `payload sample` line at the bottom: `pw:<runId>:menu:go` at 47 bytes—four parts with no display counter."

### Step 1.4: Test delayed double-taps (`--gap 2000`) — Race or replay?
- **Where:** WebStorm bottom **Terminal** tool window (same command tab).
- **Do:** Type and run:
  ```bash
  npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt
  ```
- **Say:**
  > "Now I need to tell whether this is only a concurrency race or also an unguarded replay. Still in the bottom **Terminal** tool window in WebStorm, I am running `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt`. Putting a 2,000-millisecond gap between each contact's two taps will make the duplicates disappear if concurrency is the only problem."
- **While waiting (~5–6 seconds), say:**
  > "While `recording/tap-burst.ts` runs with `--gap 2000`, the script has sent the first `Send it` tap for 20 fresh contacts, is now waiting two full seconds so every first tap finishes and commits to Postgres, and then fires the second identical `Send it` tap before draining the queue."
- **When output finishes (`20/20` DUPLICATE), say:**
  > "Looking at the completed table in the WebStorm Terminal tool window, all 20 pairs still show `2` copies and `DUPLICATE`, with `gap=2000ms: 20/20 pairs did not produce exactly one copy of the branch`. Waiting two seconds did not stop a single duplicate—proving this is an unguarded replay that lowering concurrency to 1 could never fix."

### Step 1.5: Inspect `handleButton`, `setRun`, and `worker.ts` in WebStorm
- **Where:** WebStorm top editor tab bar → `runner.ts` (original lines 211–226 and 33–41), then `server/src/worker.ts` (line 35).
- **Do:**
  1. Click the `runner.ts` tab (2nd tab from the left).
  2. Press ⌘L → `211` → Enter to view `handleButton` (lines 211–226).
  3. Press ⌘L → `33` → Enter to view `setRun` (lines 33–41).
  4. Press ⇧⌘O → `worker.ts` → Enter → ⌘L → `35` → Enter to view `concurrency: 8`.
- **Say:**
  > "To see why the code allows the replay, I am clicking the `runner.ts` tab—second from the left in WebStorm's top editor tab bar—pressing Command-L, typing `211`, and pressing Enter to inspect `handleButton` on lines 211 through 226 of `server/src/engine/runner.ts`. Lines 212 through 217 parse the payload, load the `flow_runs` row, load the graph, and check only whether `parsed.nodeId` exists—nothing ever checks whether that tap was already acted on. Lines 224 and 225 simply call `setRun` with `status: 'running'` and call `execute` again. Pressing Command-L and jumping to line 33 shows `setRun` overwriting `node_id`, `status`, and the entire `context` JSON column on every step—which also tells us we cannot store tap claims inside `flow_runs.context`. Next I am pressing Shift-Command-O, typing `worker.ts`, pressing Enter, and jumping with Command-L to line 35 of `server/src/worker.ts` to confirm the BullMQ worker runs at `concurrency: 8`, which we must preserve."

---

## 3. Stage 2 — Redis Insight (`LOOKUP`): Verify Race & Replay Timestamps

### Step 2.1: Inspect `bull:pingwell:[0-9]*` job hashes from both runs
- **Where:** macOS Dock → **Redis Insight** → top filter bar (`bull:pingwell:[0-9]*`) → circular **Refresh (`↻`)** icon next to `Last refresh` → left key list (`bull → pingwell`) → right-hand `Field | Value` table (`data`, `processedOn`, `finishedOn`).
- **Do:**
  1. Switch to Redis Insight from the dock and click the **Refresh (`↻`)** icon next to `Last refresh`.
  2. **Check Run 1 (`--gap 0`):** click two matching `'Send it'` job hashes from the first run (in a fresh Redis, jobs `21`–`60` — e.g. `HASH 21` and its partner sharing the same `externalId` around `HASH 41`) and compare the **last 5 digits** of `processedOn` (only a few milliseconds apart).
  3. **Check Run 2 (`--gap 2000`):** click a first `'Send it'` hash from the second run (in a fresh Redis, jobs `81`–`100` — e.g. `HASH 100`), read the last 5 digits of `finishedOn`, then click its partner **+20 IDs higher** (`HASH 120`) and read the last 5 digits of `processedOn` (~2,000 ms later).
- **Say:**
  > "Now I am moving my cursor to the dock and clicking **Redis Insight** to inspect the BullMQ job timing for both runs. With `bull:pingwell:[0-9]*` in the top search bar, I am clicking the circular **Refresh** arrow next to `Last refresh` to load all 120 completed job hashes. First, in the left key list under `bull → pingwell`, I am clicking a `Send it` job hash from our `--gap 0` run and reading `data` and the last five digits of `processedOn` in the right-hand table, then clicking the matching second tap hash for the same `externalId`. Both jobs carry the exact same payload and their `processedOn` timestamps are only a few milliseconds apart across two of our 8 worker slots—confirming the concurrency race. Next, I am clicking a first `Send it` job hash from our `--gap 2000` run in the left list—noting the last five digits of `finishedOn` in the right-hand table—and clicking its matching second tap hash 20 IDs later. Its `processedOn` timestamp is roughly 2,000 milliseconds after the first job finished, yet both still ran the branch—confirming the unguarded replay."

---

## 4. Stage 3 — DataGrip (`LOOKUP`): Verify DB Evidence & Choose the Unique Key

### Step 3.1: Run Query A (lines 2–9)
- **Where:** macOS Dock → **DataGrip** → `console [pingwell@localhost]` tab → click line 2 (Query A, lines 2–9) → green **`▶` Execute** button in the upper-left console toolbar (or `⌘Enter`) → bottom **Services** grid.
- **Say:**
  > "Next I am switching from Redis Insight to **DataGrip** using the dock to inspect the Postgres tables directly. Inside the `console [pingwell@localhost]` editor pane, I am clicking on line 2 inside Query A—which counts outgoing `messages` with text `'Here is the guide'` for the latest 20 `burst-` contacts—and clicking the green **Execute** play button in the upper-left console toolbar. Looking at the **Services** result grid in the bottom half of DataGrip, every `burst-` row shows `2` in the `copies` column, confirming in Postgres that every contact received two copies of the branch."

### Step 3.2: Run Query B (lines 12–16)
- **Where:** DataGrip `console [pingwell@localhost]` → click line 12 (Query B, lines 12–16) → green **`▶` Execute** button → bottom **Services** grid.
- **Say:**
  > "Now I am clicking on line 12 inside Query B in the DataGrip console—which reads incoming button-tap messages and extracts `m.payload->>'payload'`—and clicking the green **Execute** button. In the **Services** table at the bottom of DataGrip, both taps of every pair carry the exact same four-part payload string `pw:<runId>:menu:go` byte for byte."

### Step 3.3: Run Query C (lines 19–23) and decide the unique tap key
- **Where:** DataGrip `console [pingwell@localhost]` → click line 19 (Query C, lines 19–23) → green **`▶` Execute** button → bottom **Services** grid.
- **Say:**
  > "Finally in DataGrip, I am clicking on line 19 inside Query C—which selects `r.id`, `r.node_id`, `r.status`, and `r.updated_at` from `flow_runs`—and clicking the green **Execute** button. In the **Services** grid at the bottom, every run row ends at `status = 'done'` with nothing tracking which taps were already used.
  >
  > So the evidence proves this bug is **both** an unguarded replay and a concurrency race. Now let's evaluate the four candidates for what makes a tap unique:
  > 1. **Channel message ID** (Telegram `callback_query.id`, Meta `mid`) is **ruled out** because every real user tap gets a brand-new message ID—it only catches webhook redeliveries, not double-taps.
  > 2. **`flow_runs.status = 'waiting_button'`** is **ruled out** because once a flow moves from Menu A to Menu B, tapping an older button on Menu A would be dropped.
  > 3. **Bare four-part payload `pw:run:node:button`** is **ruled out** because every pass of a looping menu emits the identical string, which would block pass 2.
  > 4. **Per-display number + node + button, scoped to the run** is the key I am **keeping**. Incrementing a `buttons_shown` counter on `flow_runs` each time buttons are sent and encoding it in base 36 keeps the payload within Telegram's 64-byte limit while letting `nodeId:buttonId:shown` block duplicate taps, allow older buttons once, and allow every pass of a looping menu once."

---

## 5. Stage 4 — WebStorm (`CREATE`): Write the Three Failing Tests First (Option A)

### Step 4.1: Update import on line 12 of `server/test/engine.test.ts`
- **Where:** macOS Dock → **WebStorm** → top editor tab bar → click **`engine.test.ts`** (4th tab) → press ⌘L → `12` → Enter.
- **Exact code for line 12:**
```ts
import { enqueue, queue } from '../src/queue.js';
```
- **Say:**
  > "Now I am switching back to **WebStorm** from the dock to create our three failing tests first. Clicking the `engine.test.ts` tab—fourth from the left in the top editor tab bar—I am pressing Command-L, typing `12`, and pressing Enter. On line 12 of `server/test/engine.test.ts`, I am adding `enqueue` to the import from `../src/queue.js` so our new tests can push inbound taps directly onto the BullMQ `pingwell` queue just like webhooks do."

### Step 4.2: Append the 5 tiny helpers at the bottom of `server/test/engine.test.ts` (after line 226)
- **Where:** WebStorm `engine.test.ts` → press ⌘L → `226` → Enter → click at the end of line 226 (`});`) → press Enter twice.
- **Exact code to type after line 226 (11 lines):**
```ts
const tap = async (externalId: string, text: string, payload?: string) =>
  enqueue({ kind: 'inbound', event: { kind: 'message', channelId: (await api('GET', '/api/channels'))[0].id, externalId, text, payload } });
const out = (id: string, text: string) => q<{ payload: any }>(
  `select m.payload from messages m join contacts c on c.id=m.contact_id where c.external_id=$1 and m.direction='out' and m.text=$2 order by m.created_at,m.id`, [id, text]);
const btn = (m: any, l: string) => m.payload.buttons.find((b: any) => b.label === l).payload;
const waitOut = async (id: string, text: string, n = 1) => {
  for (let i = 0; i < 100 && (await out(id, text)).length < n; i++) await sleep(100);
  return sleep(800).then(() => out(id, text));
};
const addFlow = async (kw: string, body: { graph: any }) => {
  const f = await api('POST', '/api/flows', { name: kw });
  await api('PUT', `/api/flows/${f.id}`, { active: true, ...body });
  await api('PUT', `/api/flows/${f.id}/triggers`, [{ type: 'keyword', config: { keywords: [kw], match: 'exact' } }]);
};
```
- **Say while typing the helpers:**
  > "Now I am pressing Command-L, typing `226`, and pressing Enter to jump to the bottom of `server/test/engine.test.ts`, right below the `test-chat contacts` test so the extra contacts do not affect line 218. I am typing five small helpers: `tap` to enqueue an inbound sandbox message onto BullMQ, `out` to query outgoing messages matching a given `externalId` and `text` from Postgres, `btn` to extract a button payload by label, `waitOut` to wait until `n` matching replies arrive plus an 800-millisecond buffer and return them, and `addFlow` to create, activate, and wire an exact keyword trigger to each test flow in one call."

### Step 4.3: Add Test 1 (`20 simultaneous tap pairs + 2 s repeat`) — paste `test-flows.json` lines 8–18
- **Where:** Bottom of `server/test/engine.test.ts` (copy lines **8–18** from `test-flows.json` inside `addFlow('burst', { ... })`).
- **Exact code in `server/test/engine.test.ts`** *(9 typed lines + pasted `"graph"` from `test-flows.json` lines 8–18)*:
```ts
test('20 simultaneous tap pairs + 2 s repeat send once', async () => {
  await addFlow('burst', {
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
  const ids = Array.from({ length: 20 }, (_, i) => `p-${Date.now()}-${i}`);
  await Promise.all(ids.map((id) => tap(id, 'burst')));
  const p = await Promise.all(ids.map(async (id) => btn((await waitOut(id, 'Want the guide?'))[0], 'Send it')));
  await Promise.all(ids.flatMap((id, i) => [tap(id, 'Send it', p[i]), tap(id, 'Send it', p[i])]));
  for (const r of await Promise.all(ids.map((id) => waitOut(id, 'Here is the guide')))) assert.equal(r.length, 1, 'gap 0 duplicated');
  await sleep(2000);
  await Promise.all(ids.map((id, i) => tap(id, 'Send it', p[i])));
  await sleep(1500);
  for (const id of ids) assert.equal((await out(id, 'Here is the guide')).length, 1, 'gap 2000 duplicated');
});
```
- **Say while creating Test 1:**
  > "Below the helpers in `server/test/engine.test.ts`, I am typing Test 1: `'20 simultaneous tap pairs + 2 s repeat send once'`. Calling `addFlow('burst', {`, I click the `test-flows.json` tab, copy lines 8 through 18 for the `Tap burst` `graph`, switch back to `engine.test.ts`, and paste it in. Next I trigger `burst` for 20 contacts, grab each `'Send it'` payload with `waitOut` and `btn`, fire 40 simultaneous taps across the 8 worker slots, and assert every contact gets 1 copy of `'Here is the guide'`. Then I sleep two seconds, tap all 20 payloads again for the delayed replay, and assert every contact still has 1 copy."

### Step 4.4: Add Test 2 (`older button resumes once`) — paste `test-flows.json` lines 24–38
- **Where:** Bottom of `server/test/engine.test.ts` (copy lines **24–38** from `test-flows.json` inside `addFlow('older', { ... })`).
- **Exact code in `server/test/engine.test.ts`** *(7 typed lines + pasted `"graph"` from `test-flows.json` lines 24–38)*:
```ts
test('older button resumes once', async () => {
  await addFlow('older', {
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
  const id = `old-${Date.now()}`; await tap(id, 'older');
  const [a] = await waitOut(id, 'Menu A');
  await tap(id, 'Next', btn(a, 'Next')); await waitOut(id, 'Menu B');
  await tap(id, 'Other', btn(a, 'Other')); await waitOut(id, 'You picked Other');
  await tap(id, 'Other', btn(a, 'Other')); await tap(id, 'Next', btn(a, 'Next')); await sleep(1500);
  assert.equal((await out(id, 'You picked Other')).length, 1, 'older button replayed');
  assert.equal((await out(id, 'Menu B')).length, 1, 'first button replayed');
});
```
- **Say while creating Test 2:**
  > "Next in `server/test/engine.test.ts`, I am typing Test 2: `'older button resumes once'`. Calling `addFlow('older', {`, I switch to `test-flows.json`, copy lines 24 through 38, and paste the `Older button` `graph` into `engine.test.ts`. Then I tap `Next` on `Menu A` to move to `Menu B`, tap the older `Other` button on `Menu A` and wait for `'You picked Other'`, then re-tap both old buttons and assert `'You picked Other'` and `'Menu B'` each stay at count `1`."

### Step 4.5: Add Test 3 (`looping button works every pass once`) — paste `test-flows.json` lines 44–55
- **Where:** Bottom of `server/test/engine.test.ts` (copy lines **44–55** from `test-flows.json` inside `addFlow('loopy', { ... })`), then save with `⌘S`.
- **Exact code in `server/test/engine.test.ts`** *(7 typed lines + pasted `"graph"` from `test-flows.json` lines 44–55)*:
```ts
test('looping button works every pass once', async () => {
  await addFlow('loopy', {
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
  const id = `loop-${Date.now()}`; await tap(id, 'loopy');
  const p1 = btn((await waitOut(id, 'Another tip?'))[0], 'More');
  await tap(id, 'More', p1);
  const p2 = btn((await waitOut(id, 'Another tip?', 2))[1], 'More');
  assert.notEqual(p2, p1, 'each loop pass needs its own payload');
  await tap(id, 'More', p2); await waitOut(id, 'Here is a tip', 2);
  await tap(id, 'More', p1); await sleep(1500);
  assert.equal((await out(id, 'Here is a tip')).length, 2);
});
```
- **Say while creating Test 3:**
  > "Finally at the bottom of `server/test/engine.test.ts`, I am typing the third test: `'a looping button works on every pass, each pass once'`. Calling `addFlow('Loop', 'loopy', {`, I switch to `test-flows.json`, copy lines 44 through 55 for the `Looping menu` `graph`, switch back to `engine.test.ts`, and paste it in. Then I capture the `More` payload on pass 1 as `p1`, tap it to trigger pass 2, capture `p2`, assert `assert.notEqual(p2, p1)` so each pass has its own display number, tap `p2` for the second `'Here is a tip'`, and re-tap `p1` to assert `'Here is a tip'` stays at `2`. I am pressing Command-S to save `server/test/engine.test.ts`."

### Step 4.6: Run `npm test` to prove all three new tests fail on the buggy code
- **Where:** WebStorm bottom **Terminal** tool window (second tab).
- **Do:** Type `npm test` and press Enter.
- **Say:**
  > "Now I am clicking into the second tab of the bottom **Terminal** tool window in WebStorm, typing `npm test`, and pressing Enter to prove all three new tests fail on the current buggy code."
- **While waiting, say:**
  > "While `npm test` runs in the bottom WebStorm Terminal pane, Node is running all 20 original tests plus our 3 new button-tap tests against Postgres, Redis, and the BullMQ worker."
- **When output finishes (20 pass, 3 fail), say:**
  > "Looking at the red failure output in the WebStorm Terminal tool window, all 20 original tests still pass and all 3 of our new tests failed for the exact reasons expected: test 1 failed with `gap 0 duplicated`, test 2 failed with `older button replayed`, and test 3 failed with `each loop pass needs its own payload`. Now we are ready to implement the fix."

---

## 6. Stage 5 — WebStorm (`MODIFY`): Implement the Fix & Record Final Measurements

> **Order matters.** Edit `server/src/db/schema.sql` first and restart `npm run dev` right after saving it, because `tsx watch` restarts on `.ts` changes but **does not watch `.sql` files**.

### Step 5.1: `server/src/db/schema.sql` — Add `buttons_shown` and `taps_claimed`
- **Where:** WebStorm top editor tab bar → click **`schema.sql`** (1st tab) → press ⌘L → `105` → Enter (end of `create table if not exists flow_runs`, directly above `create index if not exists flow_runs_waiting_idx` on original line 106).
- **Exact code to insert right after line 105:**
```sql
-- Button taps: one branch per tap.
alter table flow_runs
  add column if not exists buttons_shown int not null default 0,
  add column if not exists taps_claimed text[] not null default '{}';
```
*(Double-check spelling: `taps_claimed` with an `i`!)*
- **Do:** Type the block above, press `⌘S`, click into the first **Terminal** tab (`npm run dev`), press `Ctrl+C`, and run `npm run dev` again so the boot migration creates both columns.
- **Say:**
  > "I am clicking the `schema.sql` tab—first on the left in WebStorm's top tab bar—pressing Command-L, typing `105`, and pressing Enter to land on the closing line of `create table if not exists flow_runs`, directly above `create index if not exists flow_runs_waiting_idx` on line 106. Clicking at the end of line 105 and pressing Enter, I am typing `alter table flow_runs` with `add column if not exists buttons_shown int not null default 0` and `add column if not exists taps_claimed text[] not null default '{}';`. Both columns are idempotent because `schema.sql` runs on every boot: `buttons_shown` counts button displays per run and `taps_claimed` stores claimed tap keys on the run row. Placing `alter table flow_runs` above `create index` avoids a `SHARE`-versus-exclusive-lock deadlock when two processes boot together. Now I am pressing Command-S to save `server/src/db/schema.sql`, clicking into the first **Terminal** tab running `npm run dev`, pressing Control-C to stop it, and running `npm run dev` again so the boot migration adds both columns."
- **While waiting for boot, say:**
  > "While `npm run dev` restarts in the first Terminal tab, `migrate()` in `server/src/db/index.ts` is executing `schema.sql` against Postgres to add `buttons_shown` and `taps_claimed` to `flow_runs`."

### Step 5.2: `server/src/engine/runner.ts` (top, original lines 11–19) — Add `shown` and `tapKey`
- **Where:** WebStorm top editor tab bar → click **`runner.ts`** (2nd tab) → press ⌘L → `11` → Enter.
- **Exact replacement code for `buttonPayload` and `parseButtonPayload` (original lines 11–19):**
```ts
/**
 * Button payloads carry the run and node so a tap can resume exactly where it was shown,
 * plus the display number so every display of a button set has its own payload.
 */
export const buttonPayload = (runId: string, nodeId: string, buttonId: string, shown: number) =>
  `pw:${runId}:${nodeId}:${buttonId}:${shown.toString(36)}`;

export function parseButtonPayload(p: string | undefined) {
  if (!p?.startsWith('pw:')) return null;
  const [, runId, nodeId, buttonId, shown] = p.split(':');
  if (!runId || !nodeId || !buttonId) return null;
  const tapKey = shown ? `${nodeId}:${buttonId}:${shown}` : `${nodeId}:${buttonId}`;
  return { runId, nodeId, buttonId, tapKey };
}
```
- **Say:**
  > "Now I am clicking the `runner.ts` tab—second from the left in WebStorm's top tab bar—pressing Command-L, typing `11`, and pressing Enter to update `buttonPayload` and `parseButtonPayload`. In `buttonPayload`, I am adding a fourth parameter `shown: number` and appending `:${shown.toString(36)}` in base 36 so each display of a button set gets its own fifth segment while staying within Telegram's 64-byte limit—7 remaining bytes hold a colon plus six base-36 digits, over two billion displays per run. In `parseButtonPayload`, I am destructuring `shown` as the fifth element, computing `tapKey` as `${nodeId}:${buttonId}:${shown}` with a fallback to `${nodeId}:${buttonId}` so legacy four-part payloads already in chats still resume once, and returning `{ runId, nodeId, buttonId, tapKey }`. Notice the red error marker in the right scrollbar flagging the `buttonPayload` call inside `execute`, which is our next edit."

### Step 5.3: `server/src/engine/runner.ts` (`execute`, `case 'message'`, original line 132) — Increment `buttons_shown`
- **Where:** WebStorm `runner.ts` → press ⌘L → `132` → Enter (or click the red error marker in the right scrollbar) inside `case 'message'`.
- **Exact code for `case 'message'`:**
```ts
      case 'message': {
        const buttons = (node.data.buttons ?? []).filter((b) => b.label?.trim());
        let shown = 0;
        if (buttons.length) {
          const [counted] = await q<{ buttons_shown: number }>(
            'update flow_runs set buttons_shown = buttons_shown + 1 where id = $1 returning buttons_shown',
            [run.id],
          );
          shown = counted.buttons_shown;
        }
        await send(run, contact, {
          text: renderText(node.data.text ?? '', contact),
          imageUrl: node.data.imageUrl || undefined,
          buttons: buttons.map((b) => ({ label: b.label, payload: buttonPayload(run.id, node!.id, b.id, shown) })),
        });
        if (buttons.length) return setRun(run, { status: 'waiting_button', node_id: node.id });
        node = nextNode(graph, node.id);
        continue;
      }
```
- **Say:**
  > "Pressing Command-L and jumping to `case 'message'` inside `execute` in `server/src/engine/runner.ts`, I am adding `let shown = 0;` right below `const buttons`, and when `buttons.length` is non-zero I run one atomic `update flow_runs set buttons_shown = buttons_shown + 1 where id = $1 returning buttons_shown` query and store `counted.buttons_shown` in `shown`. One `UPDATE RETURNING` increments and reads the counter atomically so two concurrent jobs on the same run never get the same number, while messages without buttons skip it. Right below inside `buttons.map`, I pass `shown` as the fourth argument to `buttonPayload`, clearing the red TypeScript error."

### Step 5.4: `server/src/engine/runner.ts` (`handleButton`, original line 217) — Atomic tap claim
- **Where:** WebStorm `runner.ts` → scroll to `handleButton`, directly below `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` and above `// Tapping an old button supersedes any other active run.`.
- **Exact code to insert inside `handleButton`:**
```ts
  // Claim this tap before acting on it: the first copy of a tap runs the branch, every repeat is dropped.
  const claimed = await one(
    `update flow_runs set taps_claimed = array_append(taps_claimed, $3)
     where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed))
     returning id`,
    [run.id, contactId, parsed.tapKey],
  );
  if (!claimed) return true;
```
*(Double-check: NO comma after `returning id`!)*
- **Do:** Type the block above and press `⌘S`.
- **Say:**
  > "Now I am scrolling down to `handleButton` in `server/src/engine/runner.ts`, clicking below `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` right above the comment about superseding older runs, and typing the core fix: a single conditional Postgres query `update flow_runs set taps_claimed = array_append(taps_claimed, $3) where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed)) returning id` passing `[run.id, contactId, parsed.tapKey]`. Postgres acquires a row lock during the update, so when two simultaneous workers arrive together, the second waits for the first commit, re-checks `not ($3 = any(taps_claimed))`, finds the key already there, and returns `null` without holding any lock across Telegram or Meta network calls. On the next line, I am typing `if (!claimed) return true;` and pressing Command-S to save `runner.ts`. Returning `true` instead of `false` tells `handleInboundMessage` the tap was handled so the button label never falls through to Input steps or keyword triggers."

### Step 5.5: `server/test/channels.test.ts` (line 106) — Update 64-byte limit & legacy 4-part test
- **Where:** WebStorm top editor tab bar → click **`channels.test.ts`** (3rd tab) → press ⌘L → `106` → Enter.
- **Exact replacement code for the test (lines 106–113):**
```ts
test('Button payloads fit Telegram’s 64-byte callback limit', () => {
  const p = buttonPayload(crypto.randomUUID(), 'n_abc123', 'b_xyz789', 36 ** 6 - 1);
  assert.ok(Buffer.byteLength(p) <= 64, `${p.length} bytes`);
  assert.deepEqual(parseButtonPayload(p)?.nodeId, 'n_abc123');
  assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');
  assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');
  assert.equal(parseButtonPayload('GET_STARTED'), null);
});
```
- **Do:** Update line 107 and add the two `tapKey` assertions, then press `⌘S`.
- **Say:**
  > "Clicking the `channels.test.ts` tab—third from the left in WebStorm's top tab bar—I am pressing Command-L, typing `106`, and pressing Enter to update `Button payloads fit Telegram's 64-byte callback limit`. On line 107, I am passing `36 ** 6 - 1` as the fourth argument to `buttonPayload`—the largest six-digit base-36 value `'zzzzzz'`, hitting exactly 64 bytes—then adding assertions for `tapKey` on both the five-part payload (`'n_abc123:b_xyz789:zzzzzz'`) and a legacy four-part payload (`'pw:r:n:b'` → `'n:b'`). I am pressing Command-S to save `server/test/channels.test.ts`."

### Step 5.6: Run post-fix `tap-burst.ts` measurements (`--gap 0` & `--gap 2000`) and save `recording/ROOT-CAUSE.md`
- **Where:** WebStorm bottom **Terminal** tool window (second tab), then `recording/ROOT-CAUSE.md` via `⇧⌘O`.
- **Do:**
  1. Run:
     ```bash
     npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt
     ```
     Confirm **`0/20`**, every pair `copies 1  ok`, payload ending in `:1` (49 bytes).
  2. Run:
     ```bash
     npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt
     ```
     Confirm **`0/20`**, every pair `copies 1  ok`.
  3. Press `⇧⌘O` → type `ROOT-CAUSE.md` → Enter → verify/update lines 8–15 with your recorded results (`20/20` and `20/20` before; `0/20` and `0/20` after) and press `⌘S`.
- **Say (gap 0):**
  > "Now that all four files are saved and `tsx watch` has reloaded `runner.ts`, I am clicking into the second tab of the bottom **Terminal** tool window in WebStorm and running `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt`."
- **While waiting, say:**
  > "While `recording/tap-burst.ts` runs at `--gap 0`, 20 contacts are firing 40 simultaneous taps across the 8 worker slots, where our conditional `UPDATE RETURNING` on `taps_claimed` should let exactly one tap per pair win."
- **When output finishes (`0/20`), say:**
  > "Looking at the results table in the WebStorm Terminal tool window, all 20 pairs show `copies 1` and `ok`, with `gap=0ms: 0/20 pairs did not produce exactly one copy of the branch`, and the `payload sample` line at the bottom now shows `:1` at 49 bytes."
- **Say (gap 2000):**
  > "Still in the bottom **Terminal** tool window in WebStorm, I am now running `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt` to verify the 2-second delayed replay case."
- **While waiting (~5–6 seconds), say:**
  > "While `recording/tap-burst.ts` waits two seconds between taps and drains the queue, every second tap should see `menu:go:1` already inside `taps_claimed`, return `true`, and send zero duplicate copies."
- **When output finishes (`0/20`), say:**
  > "All 20 pairs in the gap-2000 table show `1` copy and `ok`, ending with `gap=2000ms: 0/20 pairs did not produce exactly one copy of the branch`. Both the race and the replay are fixed."
- **Say (updating and saving `recording/ROOT-CAUSE.md`):**
  > "Now I am pressing Shift-Command-O in WebStorm, typing `ROOT-CAUSE.md`, and pressing Enter to open `recording/ROOT-CAUSE.md`. Checking lines 8 through 15, I am confirming our measured table matches the four saved logs—20 out of 20 duplicated before the fix at both 0 ms and 2000 ms, and 0 out of 20 after the fix at both gaps—along with the root-cause analysis, key comparison, deploy note, and follow-ups across lines 17 through 54. I am pressing Command-S to save `recording/ROOT-CAUSE.md`."

---

## 7. Stage 6 — WebStorm (`LOOKUP`): Final Verification & Handoff Check

### Step 6.1: Run full test suite (`npm test`) and typecheck (`npm run typecheck`)
- **Where:** WebStorm bottom **Terminal** tool window (second tab).
- **Do:** Run `npm test` (confirm 23 pass, 0 fail), then run `npm run typecheck` (confirm clean exit).
- **Say (`npm test`):**
  > "Now I am running our final verification pass inside **WebStorm**. Clicking into the second tab of the bottom **Terminal** tool window, I am typing `npm test` and pressing Enter to confirm all 23 tests pass."
- **While waiting, say:**
  > "While `npm test` runs in the bottom WebStorm Terminal pane, Node is executing `auth.test.ts`, our updated 64-byte payload test in `channels.test.ts`, and all 11 end-to-end tests in `engine.test.ts`—including the 20 simultaneous pairs, the 2-second repeat, older-button resumption, and the looping menu."
- **When output finishes (`23 pass, 0 fail`), say:**
  > "Looking at the summary at the bottom of the WebStorm Terminal tool window, all 23 tests pass with 0 failures—the 20 original tests plus all 3 new tests that failed before our fix. Next I am typing `npm run typecheck` and pressing Enter to run `tsc --noEmit` across both the `server` and `web` workspaces."
- **When `npm run typecheck` exits cleanly, say:**
  > "`npm run typecheck` exited cleanly with zero TypeScript errors across both workspaces."

### Step 6.2: Confirm `concurrency: 8` and display `recording/ROOT-CAUSE.md`
- **Where:** WebStorm → `server/src/worker.ts` (line 35), then click the `ROOT-CAUSE.md` tab so your final output is cleanly displayed on screen for the epilogue.
- **Do:** Click `worker.ts` (line 35: `concurrency: 8`), then click the `ROOT-CAUSE.md` tab in the top editor tab bar (hide/collapse the bottom Terminal pane if you want a clean full view of `ROOT-CAUSE.md`).
- **Say:**
  > "Next I am clicking the `worker.ts` tab in WebStorm's top editor tab bar and checking line 35 of `server/src/worker.ts` to confirm `concurrency: 8` remained completely untouched. Now I am clicking the `ROOT-CAUSE.md` tab in the top editor tab bar so our finalized root-cause note is open on screen as I wrap up with my closing reflection."

---

## 8. DataGrip queries (used in Stage 3)

Paste these three queries into your DataGrip SQL console tab (`console [pingwell@localhost]`) **before** pressing record:

```sql
-- A. Copies of the branch per tap-burst contact (latest run first)
select c.external_id,
       count(*) filter (where m.text = 'Here is the guide') as copies
from contacts c
join messages m on m.contact_id = c.id and m.direction = 'out'
where c.external_id like 'burst-%'
group by c.external_id
order by c.external_id desc
limit 20;

-- B. The two taps of each pair: same payload, a few ms apart
select c.external_id, m.created_at, m.payload->>'payload' as payload
from messages m join contacts c on c.id = m.contact_id
where m.direction = 'in' and m.payload ? 'payload' and c.external_id like 'burst-%'
order by c.external_id desc, m.created_at
limit 40;

-- C. The run row before the fix: finishes as 'done' with no tap-claim tracking
select r.id, r.node_id, r.status, r.updated_at
from flow_runs r join contacts c on c.id = r.contact_id
where c.external_id like 'burst-%'
order by r.created_at desc
limit 20;
```

---

## 9. After recording

- Verify your final diff matches `recording/fix.patch` (ignoring narration comments): run `git diff -- server/src server/test`.
- If any `NARRATION` comments remain in the four files (`schema.sql`, `runner.ts`, `channels.test.ts`, `engine.test.ts`), search `NARRATION` (`⇧⌘F`) and remove them while keeping short code comments (like `// Claim this tap before acting on it...`).
- Package `Deliverables.zip` as your form describes.

---

## 10. Epilogue (closing reflection — 1 to 3 minutes, strictly under 4 minutes)

### Before you start speaking the epilogue
1. **Finish and save every final output first** (`schema.sql`, `runner.ts`, `channels.test.ts`, `engine.test.ts`, the four logs in `recording/logs/`, and `recording/ROOT-CAUSE.md`).
2. **Display your final output on screen:** keep `recording/ROOT-CAUSE.md` open cleanly on screen (mouse activity is optional—you may gently scroll through `recording/ROOT-CAUSE.md` as a teaching aid while reflecting).
3. **Do NOT open `recording/BUG-REPORT.md` or any task description / goal document** during the epilogue.
4. **Aim for 1 to 3 minutes** (never over 4 minutes). The script below is ~385 words (~2.5 to 3 minutes at a calm, natural pace) and focuses on reflection, expertise, challenges, trade-offs, and takeaways rather than replaying steps.
5. **Do NOT bring up the Task Recorder before or during the epilogue.** Only open the Task Recorder to stop recording *after* you have finished speaking the last sentence.

### Spoken epilogue script

> "Now that the fix, the tests, the logs, and `recording/ROOT-CAUSE.md` are all saved, I want to reflect on the outcome and the decisions behind it.
>
> Against every requirement of the goal, the outcome is verified: `tap-burst.ts` dropped from 20 out of 20 duplicated pairs down to 0 out of 20 at both 0 milliseconds and 2,000 milliseconds; all 23 tests pass, including three new tests that failed on the buggy code covering simultaneous bursts plus a 2-second repeat, older buttons resuming once, and looping menus working on every pass; Telegram's 64-byte payload ceiling and legacy four-part payloads are covered; `npm run typecheck` is clean; and `server/src/worker.ts` keeps `concurrency: 8`.
>
> My approach was to diagnose before coding. The 2-second gap test was the turning point: still seeing 20 out of 20 duplicates proved this was primarily an unguarded replay, amplified by the 8-slot worker race. From there, the key expert choices were scoping uniqueness to `run + node + button + base-36 display number`—since message IDs, `waiting_button` status, and bare payloads each broke a real rule—and claiming taps with one atomic Postgres `UPDATE ... RETURNING` on a dedicated `taps_claimed` column rather than `flow_runs.context`, Redis `SET NX`, or `SELECT ... FOR UPDATE`, so no lock is ever held across Telegram or Meta network calls.
>
> Three real challenges shaped the fix: placing `alter table flow_runs` above `create index` in `schema.sql` to avoid a concurrent-boot deadlock; fitting the display number inside Telegram's 64-byte limit via base 36 while staying compatible with legacy four-part payloads; and returning `true` instead of `false` on duplicates in `handleButton` so button labels never fall through to keyword triggers.
>
> The result is minimal and solid, with honest trade-offs: claiming before sending means a mid-branch network failure will not re-send on BullMQ retry (safer than double-sending, weaker on partial recovery), `taps_claimed` grows on endless loops, and separate workers require the migration first. Webhook redelivery dedup, Input-step dedup, and cancelling mid-`running` competing runs stay cleanly out of scope for follow-ups.
>
> Next time, I would move schema updates into versioned pre-deploy migrations instead of a single boot transaction. My expert tip for duplicate worker side effects: always run both a 0-millisecond burst and a 2-second delayed repeat before touching concurrency—throttling workers only hides races, while an atomic conditional `UPDATE ... RETURNING` eliminates both races and replays at full throughput."

*(Pause one beat, then bring up the Task Recorder and end the recording.)*
