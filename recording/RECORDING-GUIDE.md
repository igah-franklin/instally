# Recording guide: "a button tapped twice sends its branch twice"

This is your lean, click-by-click script engineered to finish cleanly in **26–34 minutes** (well under the 45-minute cap) while satisfying 100% of your **Topology**, **What / Where / Why** narration rules, and **Epilogue** rubric.

> **Topology:** `WebStorm (LOOKUP)` → `Redis Insight (LOOKUP)` → `DataGrip (LOOKUP)` → `WebStorm (CREATE)` → `WebStorm (MODIFY)` → `WebStorm (LOOKUP)`

---

## Pacing Checkpoints (Keep a Stopwatch Next to Your Screen)

| Stopwatch | Stage Finished | Target |
|---|---|---|
| **`06:00`** | **Stage 1** — WebStorm (`LOOKUP`): `BUG-REPORT.md`, `npm test`, `--gap 0`, `--gap 2000`, `runner.ts` & `worker.ts` | ~5–6 min |
| **`08:30`** | **Stage 2** — Redis Insight (`LOOKUP`): 1 `--gap 0` pair + 1 `--gap 2000` pair | ~2–2.5 min |
| **`11:30`** | **Stage 3** — DataGrip (`LOOKUP`): Queries A, B, C + 4-key decision | ~3 min |
| **`16:30`** | **Stage 4** — WebStorm (`CREATE`): call `startFlow` + `handleButton` directly (~25 tiny lines + pasting 3 graphs from `test-flows.json`) + failing `npm test` | ~5 min |
| **`25:30`** | **Stage 5** — WebStorm (`MODIFY`): `schema.sql` (+ restart), `runner.ts`, `channels.test.ts`, post-fix `tap-burst` ×2, save `ROOT-CAUSE.md` | ~8–9 min |
| **`30:30`** | **Stage 6** — WebStorm (`LOOKUP`) + **2-min Epilogue**: final `npm test` (23/23), `typecheck`, `worker.ts` L35, Epilogue | ~5 min |

---

## Narration & Speed Rules (Read Before Recording)

1. **Always narrate the Three W's (What, Where, Why)** — name the exact app, tab, panel/toolbar, file path, and line number, and explain *why*. Never say *"here"*, *"this"*, *"that"*, *"this button"*, or *"this menu"*.
2. **Keep every spoken cue to 1–2 crisp sentences.** Long speeches burn 15+ minutes in Stages 1–3 before you even open `engine.test.ts`.
3. **Never type `// NARRATION:` comments on camera** — only type the clean code blocks below.
4. **Minimal live typing (~25 short lines in `engine.test.ts`!):**
   - Import `startFlow` and `handleButton` directly from `../src/engine/runner.js` — zero BullMQ polling loops, zero SQL joins, zero `triggers` calls!
   - Copy the **3 `"graph"` blocks straight from `recording/test-flows.json` (lines 8–18, 24–38, 44–55)** — zero JSON typing!
   - Use **WebStorm autocomplete (`Tab`)** and **`⌘D` (Duplicate Line)** for repeated lines.
5. **No dead air:** read the short **"While waiting, say:"** cues whenever tests or `tap-burst.ts` are running.

---

## 0. Files Touched by the Fix

| # | File | What changes |
|---|---|---|
| 1 | `server/src/db/schema.sql` | Add `buttons_shown` and `taps_claimed` on `flow_runs` |
| 2 | `server/src/engine/runner.ts` | Add base-36 display counter to payload, increment on send, atomically claim tap in `handleButton` |
| 3 | `server/test/channels.test.ts` | Verify 64-byte worst-case (`36 ** 6 - 1` → `zzzzzz`) + legacy 4-part `tapKey` |
| 4 | `server/test/engine.test.ts` | Three new tests: 20 simultaneous pairs + 2 s repeat, older button, looping menu |

`server/src/worker.ts` line 35 keeps `concurrency: 8` untouched.

---

## 1. Before You Press Record

1. **Reset code to the buggy state:** `git apply -R recording/fix.patch` (or confirm `grep taps_claimed server/src/engine/runner.ts` returns nothing).
2. **Reset DB & Redis cleanly** (keeps your login & installed flows, resets Redis job IDs to `1`):
 ```bash
 docker exec -i instally-postgres-1 psql -U pingwell -d pingwell -c "
 delete from contacts where external_id like 'burst-%' or external_id like 'p-%' or external_id like 'old-%' or external_id like 'loop-%';
 alter table flow_runs drop column if exists buttons_shown, drop column if exists taps_claimed;
 "
 docker exec -i instally-redis-1 redis-cli FLUSHALL
 ```
3. **Start `npm run dev`** in WebStorm's **first Terminal tab**. Open a **second Terminal tab** next to it for `npm test`, `tap-burst.ts`, and `npm run typecheck`.
4. *(Only if brand-new DB)* Sign up once at `http://localhost:3000`, close browser, and run `npx tsx recording/tap-burst.ts --setup`.
5. **Redis Insight:** connect to `127.0.0.1:6379`, set search box to **`bull:pingwell:[0-9]*`**, select **`Hash`**, widen the **`Value`** column slightly.
6. **DataGrip:** open `console [pingwell@localhost]` with the 3 queries in Section 8, and set **Customize → When inside statement → Smallest statement** so `▶` runs the single query immediately.
7. **WebStorm tabs (left to right along the top tab bar):**
   1. `schema.sql`
   2. `runner.ts`
   3. `channels.test.ts`
   4. `engine.test.ts`
   5. `test-flows.json` *(for copying lines 8–18, 24–38, 44–55 in Stage 4)*
   6. `BUG-REPORT.md` *(active tab when you press Record)*

---

## 2. Stage 1 — WebStorm (`LOOKUP`) `[Target: 00:00 → 06:00]`

### Step 1.1: Read `recording/BUG-REPORT.md` (~45 s)
- **Where:** WebStorm center editor pane, `recording/BUG-REPORT.md` tab.
- **Say:**
 > "I am starting in **WebStorm** on the `recording/BUG-REPORT.md` tab in the center editor pane to review the backend lead's bug report. Lines 5 through 21 explain that tapping a flow button twice sends its entire branch twice, even seconds apart. My goal is to determine from evidence whether the cause is a concurrency race or an unguarded replay, pick the right tap uniqueness key, write failing tests first, fix it while preserving older buttons, looping menus, Telegram's 64-byte limit, and worker concurrency of 8, and deliver the root-cause note."

### Step 1.2: Run baseline `npm test` (~45 s)
- **Where:** WebStorm bottom **Terminal** tool window, second tab (right of `npm run dev`).
- **Do:** Click inside the second Terminal tab, type `npm test`, press Enter.
- **Say:**
 > "Clicking into the second **Terminal** tab at the bottom of WebStorm, I am typing `npm test` and pressing Enter to check our baseline."
- **While waiting, say:**
 > "Node is running `auth.test.ts`, `channels.test.ts`, and `engine.test.ts` against Postgres, Redis, and the BullMQ worker."
- **When finished (20 pass), say:**
 > "All 20 existing tests pass in the Terminal output because none of them tap the same button twice."

### Step 1.3: Reproduce simultaneous double-taps (`--gap 0`) (~1 min)
- **Where:** Same WebStorm bottom **Terminal** tab.
- **Do:** Run:
 ```bash
 npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt
 ```
- **Say:**
 > "In the same bottom **Terminal** tab, I am running `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` to fire 20 simultaneous button-tap pairs onto the BullMQ queue and save the before log."
- **While waiting, say:**
 > "The script is triggering the `Tap burst` flow for 20 contacts, enqueuing 40 simultaneous `Send it` jobs across our 8 worker slots, and waiting three seconds to count replies."
- **When finished (`20/20 DUPLICATE`), say:**
 > "Every row from pair 1 to 20 shows `2` copies and `DUPLICATE` (`20/20`), and the `payload sample` at the bottom is a 47-byte four-part string `pw:<runId>:menu:go` with no display counter."

### Step 1.4: Test delayed double-taps (`--gap 2000`) (~1 min)
- **Where:** Same WebStorm bottom **Terminal** tab.
- **Do:** Run:
 ```bash
 npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt
 ```
- **Say:**
 > "Now I am running `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt` in the bottom **Terminal** tab to separate a concurrency race from an unguarded replay."
- **While waiting (~5 s), say:**
 > "Each contact gets its first tap, waits two full seconds so that tap completely finishes, and then receives the exact same tap again."
- **When finished (`20/20 DUPLICATE`), say:**
 > "Still 20 out of 20 `DUPLICATE` even two seconds later—proving this is an unguarded replay that throttling concurrency to 1 would not fix."

### Step 1.5: Inspect `runner.ts` and `worker.ts` (~1.5 min)
- **Where:** WebStorm top editor tab bar → `runner.ts` (2nd tab) → ⌘L `211`, then ⌘L `33`, then ⇧⌘O `worker.ts` → ⌘L `35`.
- **Say:**
 > "Clicking the `runner.ts` tab in WebStorm's top tab bar and pressing Command-L to jump to line 211, `handleButton` parses the payload, loads the `flow_runs` row, checks only that `parsed.nodeId` exists on line 217, and immediately calls `setRun` and `execute` on lines 224 and 225 without ever checking if the tap was already handled. Jumping with Command-L to line 33, `setRun` overwrites the whole `context` JSON column on every update, so we cannot store tap claims inside `context`. Finally, opening `server/src/worker.ts` via Shift-Command-O and jumping to line 35 confirms `concurrency: 8`, which must stay unchanged."

---

## 3. Stage 2 — Redis Insight (`LOOKUP`) `[Target: 06:00 → 08:30]`

- **Where:** macOS Dock → **Redis Insight** → search bar (`bull:pingwell:[0-9]*`) → circular **Refresh (`↻`)** icon next to `Last refresh` → left key list (`bull → pingwell`) → right `Field | Value` table.
- **Do:**
 1. Click **Refresh (`↻`)** to load the 120 jobs (`1–60` = `--gap 0`, `61–120` = `--gap 2000`).
 2. Click one `--gap 0` `Send it` hash (e.g., `HASH 21`) and its matching partner for the same `externalId` (around `HASH 41`), reading the **last 5 digits** of `processedOn`.
 3. Click `HASH 100` (last 5 digits of `finishedOn`), then click `HASH 120` (last 5 digits of `processedOn`, ~2,000 ms later).
- **Say:**
 > "Switching to **Redis Insight** from the dock, I have `bull:pingwell:[0-9]*` in the top filter bar and I am clicking the circular **Refresh** icon next to `Last refresh` to load all 120 job hashes. Clicking a `Send it` hash from our `--gap 0` run in the left list and its matching pair for the same `externalId`, the right-hand table shows identical payloads and `processedOn` timestamps only milliseconds apart across two of the 8 worker slots—confirming the race. Next, clicking `HASH 100` from our `--gap 2000` run and its matching pair `HASH 120` twenty IDs later, `processedOn` is roughly 2,000 milliseconds after `HASH 100`'s `finishedOn`—confirming the unguarded replay."

---

## 4. Stage 3 — DataGrip (`LOOKUP`) `[Target: 08:30 → 11:30]`

- **Where:** macOS Dock → **DataGrip** → `console [pingwell@localhost]` → click Query A (line 2) → **`▶`**, Query B (line 12) → **`▶`**, Query C (line 19) → **`▶`** → read bottom **Services** grid.
- **Say (Query A):**
 > "Switching to **DataGrip** from the dock, I am clicking line 2 inside Query A in `console [pingwell@localhost]` and clicking the green **Execute** button in the upper-left toolbar. In the bottom **Services** grid, every `burst-` contact shows `2` in `copies`, confirming duplicate deliveries in Postgres."
- **Say (Query B):**
 > "Clicking line 12 inside Query B and clicking **Execute**, the bottom **Services** grid shows both taps of every pair carry the exact same four-part payload `pw:<runId>:menu:go`."
- **Say (Query C + key decision):**
 > "Clicking line 19 inside Query C and clicking **Execute**, every `flow_runs` row ends at `status = 'done'` with nothing tracking claimed taps. So the evidence proves **both** an unguarded replay and a concurrency race. Evaluating the four key candidates: channel message IDs change on every real tap, so they cannot catch double-taps; guarding on `status = 'waiting_button'` would break older buttons once the flow moves on; and the bare four-part payload would break looping menus because every pass emits the same string. Keeping **run + node + button + a base-36 display number** solves all three while fitting inside Telegram's 64-byte limit."

---

## 5. Stage 4 — WebStorm (`CREATE`) `[Target: 11:30 → 16:30]`

### Step 4.1: Import `startFlow` and `handleButton` on line 10 of `server/test/engine.test.ts`
- **Where:** WebStorm → `engine.test.ts` tab (4th tab) → ⌘L `10` → Enter → add one line right below line 10:
```ts
import { startFlow, handleButton } from '../src/engine/runner.js';
```
- **Say:**
  > "Switching back to **WebStorm**, I am clicking the `engine.test.ts` tab, jumping to line 10 with Command-L, and importing `startFlow` and `handleButton` directly from `../src/engine/runner.js` so we can write clean, deterministic integration tests directly against Postgres without polling boilerplate."

### Step 4.2: Type 4 tiny helpers at the bottom of `server/test/engine.test.ts` (after line 226 — 10 lines)
- **Where:** Press ⌘L `226` → Enter → click end of line 226 (`});`) → press Enter twice → type:
```ts
let cid = '';
const runFlow = async (body: any) => {
  const f = await api('POST', '/api/flows', { name: 't' });
  await api('PUT', `/api/flows/${f.id}`, { active: true, ...body });
  cid = (await api('GET', '/api/sandbox/contact')).id;
  await startFlow(cid, f.id);
};
const out = (text: string) => q(`select payload from messages where contact_id=$1 and text=$2 order by created_at, id`, [cid, text]);
const btn = async (text: string, i = 0) => (await out(text)).at(-1).payload.buttons[i].payload;
const tap = (p: string) => handleButton(cid, p);
```
- **Say:**
  > "Jumping to line 226 at the bottom of `engine.test.ts`, I am typing four tiny helpers sharing the sandbox contact ID `cid`: `runFlow` creates a flow with a pasted graph and runs `startFlow`, `out` reads matching messages in order, `btn` grabs the `i`-th button payload from the latest matching message, and `tap` calls `handleButton` for that contact."

### Step 4.3: Add Test 1 (`simultaneous + 2 s later`) — 3 tiny actions

1. **Type these 2 lines** right below `tap` in `engine.test.ts`:
```ts
test('double tap sends branch once: simultaneous + 2s later', async () => {
  await runFlow({
```
2. **Paste the graph:** Click **`test-flows.json`** (5th tab) → highlight **lines 8–18** → `⌘C` → click **`engine.test.ts`** → press **`⌘V`**.
3. **Close `runFlow` and type these 6 lines:**
```ts
  });
  const p = await btn('Want the guide?');
  await Promise.all([tap(p), tap(p)]);
  assert.equal((await out('Here is the guide')).length, 1, 'simultaneous duplicate');
  await sleep(2000); await tap(p);
  assert.equal((await out('Here is the guide')).length, 1, '2s replay duplicate');
});
```
- **Say:**
  > "Typing Test 1 in `engine.test.ts`, I paste the `Tap burst` `graph` from `test-flows.json` lines 8 through 18 into `runFlow`, fire two simultaneous `tap` calls with `Promise.all` to test the Postgres race and assert 1 copy of `'Here is the guide'`, then sleep two seconds, call `tap` again for the replay case, and assert the count stays at 1."

### Step 4.4: Add Test 2 (`older button resumes once`) — 3 tiny actions

1. **Type these 2 lines** right below Test 1 in `engine.test.ts`:
```ts
test('older button resumes once', async () => {
  await runFlow({
```
2. **Paste the graph:** Click **`test-flows.json`** (5th tab) → highlight **lines 24–38** → `⌘C` → click **`engine.test.ts`** → press **`⌘V`**.
3. **Close `runFlow` and type these 5 lines:**
```ts
  });
  await tap(await btn('Menu A', 0));
  const other = await btn('Menu A', 1);
  await tap(other); await tap(other);
  assert.equal((await out('You picked Other')).length, 1, 'older button replayed');
});
```
- **Say:**
  > "Typing Test 2—`'older button resumes once'`—I paste lines 24 through 38 from `test-flows.json` into `runFlow`, tap `Next` on `Menu A` to advance to `Menu B`, then tap the older `Other` button twice and assert `'You picked Other'` was sent exactly once."

### Step 4.5: Add Test 3 (`looping button works every pass once`) — 3 tiny actions

1. **Type these 2 lines** right below Test 2 in `engine.test.ts`:
```ts
test('looping button works every pass once', async () => {
  await runFlow({
```
2. **Paste the graph:** Click **`test-flows.json`** (5th tab) → highlight **lines 44–55** → `⌘C` → click **`engine.test.ts`** → press **`⌘V`**.
3. **Close `runFlow` and type these 6 lines**, then press **`⌘S`** to save `engine.test.ts`:
```ts
  });
  const p1 = await btn('Another tip?');
  await tap(p1);
  const p2 = await btn('Another tip?');
  assert.notEqual(p2, p1, 'loop needs unique payload');
  await tap(p2); await tap(p1);
  assert.equal((await out('Here is a tip')).length, 2);
});
```
- **Say:**
  > "Typing Test 3—`'looping button works every pass once'`—I paste lines 44 through 55 from `test-flows.json` into `runFlow`, assert pass 2's `More` payload differs from pass 1's, tap pass 2 for the second tip, and re-tap pass 1 to verify `'Here is a tip'` stays at 2. Pressing Command-S to save `engine.test.ts`."

### Step 4.6: Run `npm test` to confirm all 3 new tests fail
- **Where:** WebStorm bottom **Terminal** tool window (second tab).
- **Say:**
  > "Running `npm test` in the second **Terminal** tab at the bottom of WebStorm to confirm our three new tests fail on the unfixed code."
- **While waiting, say:**
  > "Node is executing all 20 existing tests plus our 3 new button-tap tests against Postgres, Redis, and BullMQ."
- **When finished (20 pass, 3 fail), say:**
  > "All 20 existing tests pass and all 3 new tests fail exactly as expected: `simultaneous duplicate`, `older button replayed`, and `loop needs unique payload`."

---

## 6. Stage 5 — WebStorm (`MODIFY`) `[Target: 16:30 → 25:30]`

> **Order matters:** Save `schema.sql` first and restart `npm run dev` immediately (`tsx watch` does not watch `.sql` files).

### Step 5.1: `server/src/db/schema.sql` (after line 105) + restart `npm run dev`
- **Where:** `schema.sql` tab (1st tab) → ⌘L `105` → Enter (between `);` of `flow_runs` and `create index if not exists flow_runs_waiting_idx` on line 106). *(Tip: press `⌘D` on line 2 to duplicate `add column if not exists`!)*
```sql
alter table flow_runs
  add column if not exists buttons_shown int not null default 0,
  add column if not exists taps_claimed text[] not null default '{}';
```
*(Check spelling: `taps_claimed` with an `i`!)*
- **Do:** Save (`⌘S`), click the first Terminal tab (`npm run dev`), press `Ctrl+C`, and run `npm run dev` again.
- **Say:**
 > "Clicking the `schema.sql` tab and jumping to line 105 with Command-L, I am adding an idempotent `alter table flow_runs` for `buttons_shown int not null default 0` and `taps_claimed text[] not null default '{}'` directly above `flow_runs_waiting_idx` on line 106—placing `alter table` above `create index` prevents a `SHARE`-versus-exclusive-lock deadlock during concurrent boots. Saving with Command-S, I am clicking the first **Terminal** tab, pressing Control-C, and restarting `npm run dev` so the boot migration adds both columns."

### Step 5.2: `server/src/engine/runner.ts` (top, original lines 12–19)
- **Where:** `runner.ts` tab (2nd tab) → ⌘L `12` → Enter *(leave the existing comment on line 11 alone!)*.
```ts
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
 > "Clicking the `runner.ts` tab and jumping to line 12, I am adding `shown: number` to `buttonPayload` and appending `:${shown.toString(36)}` in base 36 so over two billion displays fit inside the 7 bytes left under Telegram's 64-byte limit. In `parseButtonPayload`, I destructure `shown`, build `tapKey` with a legacy four-part fallback `${nodeId}:${buttonId}`, and return `tapKey`."

### Step 5.3: `server/src/engine/runner.ts` (`execute` → `case 'message'`, original line 132)
- **Where:** `runner.ts` → ⌘L `132` (or click the red error marker in the right scrollbar). Type just these **3 lines** below `const buttons = ...`, then add `, shown` inside `buttonPayload(...)`:
```ts
        const shown = buttons.length
          ? (await one('update flow_runs set buttons_shown=buttons_shown+1 where id=$1 returning buttons_shown', [run.id])).buttons_shown
          : 0;
```
And on the `buttons:` line right below:
```ts
          buttons: buttons.map((b) => ({ label: b.label, payload: buttonPayload(run.id, node!.id, b.id, shown) })),
```
- **Say:**
 > "Jumping to `case 'message'` inside `execute` in `runner.ts`, I add an atomic `update flow_runs set buttons_shown = buttons_shown + 1 where id = $1 returning buttons_shown` query via `one` when `buttons.length` is non-zero, and pass `shown` into `buttonPayload`, clearing the red TypeScript error."

### Step 5.4: `server/src/engine/runner.ts` (`handleButton`, original line 217)
- **Where:** `runner.ts` → scroll to `handleButton`, right below `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;`.
```ts
  const claimed = await one(
    `update flow_runs set taps_claimed=array_append(taps_claimed,$3) where id=$1 and contact_id=$2 and not ($3=any(taps_claimed)) returning id`,
    [run.id, contactId, parsed.tapKey],
  );
  if (!claimed) return true;
```
*(Double-check: NO comma after `returning id`!)*
- **Do:** Type and save (`⌘S`).
- **Say:**
 > "Scrolling to `handleButton` in `runner.ts` right below `graph.nodes.some`, I am typing the atomic conditional `update flow_runs set taps_claimed = array_append(taps_claimed, $3) where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed)) returning id`. Postgres serializes two simultaneous workers on the row update so exactly one wins with zero locks held across network sends. Below it, `if (!claimed) return true;` marks duplicates as handled so button labels never fall through to keyword triggers. Saving `runner.ts` with Command-S."

### Step 5.5: `server/test/channels.test.ts` (line 106)
- **Where:** `channels.test.ts` tab (3rd tab) → ⌘L `106` → Enter. *(Tip: press `⌘D` on line 109 twice to create the two `tapKey` assertions!)*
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
- **Do:** Edit and save (`⌘S`).
- **Say:**
 > "Clicking the `channels.test.ts` tab and jumping to line 106, I am passing `36 ** 6 - 1` (`zzzzzz`, exactly 64 bytes) to `buttonPayload` and asserting `tapKey` for both the five-part payload and a legacy four-part payload `pw:r:n:b`, then saving with Command-S."

### Step 5.6: Run post-fix `tap-burst.ts` (`--gap 0` & `--gap 2000`) and save `recording/ROOT-CAUSE.md`
- **Where:** WebStorm second **Terminal** tab, then `recording/ROOT-CAUSE.md` via `⇧⌘O`.
- **Do:**
 ```bash
 npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt
 npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt
 ```
 Then open `recording/ROOT-CAUSE.md`, confirm lines 8–15 match (`20/20`, `20/20` before; `0/20`, `0/20` after), and save (`⌘S`).
- **Say:**
 > "Clicking into the second **Terminal** tab in WebStorm, I am running `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt`."
 *(When `0/20` prints:)*
 > "All 20 pairs show `copies 1` and `ok` (`0/20`), and the payload sample now ends in `:1` at 49 bytes. Now I am running `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt`."
 *(When `0/20` prints:)*
 > "Again `0/20`, every pair `copies 1 ok`. Now I am opening `recording/ROOT-CAUSE.md` via Shift-Command-O, confirming lines 8 through 15 match our four logs (`20/20` before, `0/20` after at both gaps) alongside the root-cause analysis and follow-ups, and pressing Command-S to save."

---

## 7. Stage 6 — WebStorm (`LOOKUP`) `[Target: 25:30 → 30:30]`

### Step 6.1: Final `npm test`, `npm run typecheck`, and `worker.ts` check
- **Where:** WebStorm second **Terminal** tab, then `worker.ts` line 35, then display `ROOT-CAUSE.md` cleanly on screen.
- **Say:**
 > "Running our final verification pass in WebStorm's second **Terminal** tab: typing `npm test` and pressing Enter."
 *(When `23 pass, 0 fail` prints:)*
 > "All 23 tests pass with 0 failures—the 20 original tests plus all 3 new tests. Now running `npm run typecheck`."
 *(When clean:)*
 > "`npm run typecheck` exited cleanly with zero errors across both workspaces. Checking line 35 of `server/src/worker.ts` confirms `concurrency: 8` stayed untouched. Now I am clicking the `ROOT-CAUSE.md` tab so our final root-cause note is open on screen for my closing reflection."

---

## 8. DataGrip Queries (Paste into `console [pingwell@localhost]` Before Recording)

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

## 9. After Recording

- Confirm `git diff -- server/src server/test` is clean (no leftover `NARRATION` comments).
- Package `Deliverables.zip` as required.

---

## 10. Epilogue (~2 minutes — strictly under 4 minutes)

### Checklist before speaking
1. All outputs are saved (`schema.sql`, `runner.ts`, `channels.test.ts`, `engine.test.ts`, `recording/logs/`, `recording/ROOT-CAUSE.md`).
2. Keep **`recording/ROOT-CAUSE.md`** open on screen (optional gentle scrolling; **do NOT open `BUG-REPORT.md` or the goal doc**).
3. **Do NOT open the Task Recorder** until *after* you finish speaking the last sentence.

### Spoken epilogue script (~275 words ≈ 1.8–2.1 min)

> "With the code fix, tests, logs, and `recording/ROOT-CAUSE.md` all saved, I want to reflect on the outcome and key decisions.
>
> Every acceptance requirement is verified: `tap-burst.ts` went from 20 out of 20 duplicated pairs down to 0 out of 20 at both 0 milliseconds and 2,000 milliseconds; all 23 tests pass, including three new tests that failed on the buggy code covering simultaneous pairs plus a 2-second repeat, older buttons resuming once, and looping menus working on every pass; Telegram's 64-byte payload limit and legacy four-part payloads are covered; `npm run typecheck` is clean; and `server/src/worker.ts` keeps `concurrency: 8`.
>
> The pivotal choice was diagnosing before coding: the 2-second gap test proved this was primarily an unguarded replay amplified by an 8-worker race. From there, scoping uniqueness to `run + node + button + base-36 display number` avoided the pitfalls of message IDs, `waiting_button` status, and bare payloads, while a single conditional Postgres `UPDATE RETURNING` on `taps_claimed` beat `flow_runs.context`, Redis `SET NX`, and `SELECT FOR UPDATE` because no lock is ever held across network sends.
>
> Three challenges stood out: ordering `alter table flow_runs` above `create index` in `schema.sql` to avoid concurrent-boot deadlocks, packing the display counter into 64 bytes with base 36 while preserving legacy payloads, and returning `true` on duplicates in `handleButton` so labels never trigger keywords.
>
> Honest trade-offs: claiming before sending means a mid-branch send failure won't re-send on BullMQ retry, `taps_claimed` grows on endless loops, and separate workers need the migration first. Next time, I would use versioned pre-deploy migrations instead of one boot transaction. My expert tip: always run both a 0-millisecond burst and a 2-second repeat before touching worker concurrency."

*(Pause one beat, then open the Task Recorder and stop recording.)*
