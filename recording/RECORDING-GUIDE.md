# Recording guide: "a button tapped twice sends its branch twice"

This is your click-by-click, word-for-word script for the session. It follows your exact **Topology** in order with zero extra app switches, includes only what you actually do on camera, and uses clear **What / Where / Why** narration throughout:

> **Topology:** `WebStorm (LOOKUP)` → `Redis Insight (LOOKUP)` → `DataGrip (LOOKUP)` → `WebStorm (CREATE)` → `WebStorm (MODIFY)` → `WebStorm (LOOKUP)`

Every changed spot in the four code files carries a matching `// NARRATION:` (or `-- NARRATION:` in SQL) comment. Before the fix ships, remove those `NARRATION` comments across the four files (see Section 9: "After recording").

---

## Narration Rules (Read Before Recording)

Every action on screen must narrate the **Three W's** so a listener with their eyes closed could follow along:

1. **WHAT** you are doing — moving your cursor, clicking, scrolling, switching apps, typing a command, typing code, or reading output.
2. **WHERE** it is on the screen — the exact app, dock/window region, panel/toolbar/tab/menu name, neighboring control, and (in code) the exact file path and line number.
3. **WHY** you are doing it — the purpose of every sub-goal, workflow step, and non-obvious click or line of code.

**Strict habits to follow:**
- **Never use vague pointer words** like *"here"*, *"this"*, *"that"*, *"this button"*, *"this menu"*, or *"this line"*. Name the exact control, tab, file, column, value, or line number instead.
- **In code**, always name the file, the line number your cursor is on, the code you are reading or typing, and why it matters.
- **Never leave long silences.** Whenever a command, test suite, server restart, or query is running, read the **"While waiting, say:"** lines out loud.

---

## 0. The files

### Files the fix changes (final output 1)

| # | File | What changes | How to open it in WebStorm |
|---|------|--------------|----------------------------|
| 1 | `server/src/db/schema.sql` | Two new columns on `flow_runs`: `buttons_shown` and `taps_claimed` | ⇧⌘O → type `schema.sql` → ⌘L → line number |
| 2 | `server/src/engine/runner.ts` | Payload gets a display number, each display is counted, and each tap is claimed atomically | ⇧⌘O → type `runner.ts` |
| 3 | `server/test/channels.test.ts` | The byte-limit test now proves the worst-case payload still fits in 64 bytes and old 4-part payloads still parse | ⇧⌘O → type `channels.test.ts` |
| 4 | `server/test/engine.test.ts` | Three new tests: 20 simultaneous pairs plus a repeat 2 s later, older button, and looping button | ⇧⌘O → type `engine.test.ts` |

Nothing else in `server/` or `web/` changes. The worker stays at `concurrency: 8` (`server/src/worker.ts`, line 35).

### Recording files (in `recording/`, not part of the app)

| File | Role |
|------|------|
| `recording/tap-burst.ts` | **Input 3.** Fires N tap pairs at the BullMQ queue with a set gap and counts copies of the branch per pair. Contains no fix. |
| `recording/test-flows.json` | **Input 4.** The three test flows (`Tap burst`, `Older button`, `Looping menu`). `tap-burst.ts --setup` installs them. |
| `recording/BUG-REPORT.md` | **Input 2.** The backend lead's bug report. |
| `recording/ROOT-CAUSE.md` | **Final output 2.** The root-cause note. Update with your recorded numbers during Stage 5. |
| `recording/logs/reference-*.txt` | Reference measured runs so you know what to expect. Your on-camera logs are **final output 3**. |
| `recording/fix.patch` | Complete fix as a patch backup (synced with the four code files). |

---

## 1. Before you press record

1. **Reset the four app files to the buggy state (keeping the fix backed up in `recording/fix.patch`):**
   - If the fix is already committed on your branch:
     ```bash
     git apply -R recording/fix.patch
     ```
     (To restore anytime: `git checkout -- server/src server/test` or `git apply recording/fix.patch`.)
   - If the fix is uncommitted:
     ```bash
     git stash push -m "duplicate-tap fix" -- server/src server/test
     ```
2. Start Postgres and Redis (`docker compose up -d`, or your local instances) and make sure `.env` points at them.
3. Start the app in WebStorm's first **Terminal** tab: `npm run dev`. The BullMQ worker runs in-process, and `schema.sql` migrates on boot. Open a second **Terminal** tab right next to it for running `npm test`, `tap-burst.ts`, and `npm run typecheck`.
4. If this database has no account yet, sign up once in the dashboard before recording, then close/minimize the browser—you will not need the browser during recording.
5. Install the test flows: `npx tsx recording/tap-burst.ts --setup`.
6. **Redis Insight:** connect to the app's Redis instance and type `bull:pingwell:*` into the key filter box at the top left of the Browser view.
7. **DataGrip:** connect to the `pingwell` Postgres database and open a SQL query console containing the three queries in Section 8.
8. **WebStorm:** open the repo, open the four code files as tabs along the top editor tab bar in left-to-right order (`schema.sql`, `runner.ts`, `channels.test.ts`, `engine.test.ts`), and also open `recording/BUG-REPORT.md` as your active tab so you start on it. Make sure line numbers are visible in the left editor gutter.

> If you run the test suite against a **brand-new, empty** database, the first run can fail with `duplicate key ... pg_extension_name_index`. That is an existing race between the test files on `create extension pgcrypto` and is not part of this bug. Run `npm run migrate:dev -w server` once first.

---

## 2. Stage 1 — WebStorm (`LOOKUP`): Reproduce & Diagnose

### Step 1.1: Open the session and read `recording/BUG-REPORT.md`
- **Where:** WebStorm main editor pane, `recording/BUG-REPORT.md` tab.
- **Do:** Scroll gently down lines 1–21 of `recording/BUG-REPORT.md` while reading the problem and rules.
- **Say:**
  > "Hello, I am starting inside **WebStorm** with the `recording/BUG-REPORT.md` tab open in the main editor pane in the center of the screen so I can review the backend lead's bug report before making any changes. Reading lines 5 through 21 of `recording/BUG-REPORT.md`, when a contact taps a flow button twice in our Fastify and TypeScript DM automation app, every message in that button's branch is sent twice. My goal is to reproduce the bug, prove from evidence whether the cause is a concurrency race or an unguarded replay, decide which key uniquely identifies a tap, write failing tests first, implement the fix in WebStorm while keeping older buttons working, looping menus working on every pass, Telegram payloads within 64 bytes, and worker concurrency at 8, and deliver the verified fix with a root-cause note in `recording/ROOT-CAUSE.md`."

### Step 1.2: Run the baseline test suite (`npm test`)
- **Where:** WebStorm bottom **Terminal** tool window (second terminal tab, to the right of the running `npm run dev` tab).
- **Do:** Click inside the second tab in the bottom WebStorm Terminal tool window, type `npm test`, and press Enter.
- **Say:**
  > "Now I am moving my cursor down to the bottom of **WebStorm** and clicking inside the second tab of the **Terminal** tool window, next to the running `npm run dev` tab, to check our baseline tests. I am typing `npm test` at the shell prompt and pressing Enter."
- **While waiting, say:**
  > "While `npm test` is running in the bottom WebStorm Terminal pane, Node's test runner is executing `auth.test.ts`, `channels.test.ts`, and `engine.test.ts` against Postgres, Redis, and the BullMQ worker."
- **When output finishes (20 pass), say:**
  > "Looking at the summary at the bottom of the WebStorm Terminal tool window, all 20 existing tests pass—5 in `auth.test.ts`, 7 in `channels.test.ts`, and 8 in `engine.test.ts`. Everything is green only because the existing suite never taps the same button twice."

### Step 1.3: Reproduce simultaneous double-taps (`--gap 0`)
- **Where:** WebStorm bottom **Terminal** tool window (same command tab).
- **Do:** Type `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` and press Enter.
- **Say:**
  > "Still inside the bottom **Terminal** tool window in WebStorm, I am typing `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` and pressing Enter. Passing `--gap 0` sends 20 contacts into the `Tap burst` flow and fires two identical `Send it` button taps per contact at the exact same millisecond onto the BullMQ queue, saving our before-fix log to `recording/logs/before-gap0.txt`."
- **While waiting, say:**
  > "While `recording/tap-burst.ts` runs in the Terminal pane, the script is triggering the `Want the guide?` menu for all 20 contacts, enqueuing 40 simultaneous button-tap jobs onto the `pingwell` BullMQ queue across our 8 worker slots, and waiting three seconds for the queue to drain before counting how many copies of `Here is the guide` each contact received."
- **When output finishes (`20/20` DUPLICATE), say:**
  > "Looking at the completed table in the WebStorm Terminal tool window, every pair from 1 through 20 shows `2` in the `copies` column and `DUPLICATE` in the `result` column, ending with `gap=0ms: 20/20 pairs did not produce exactly one copy of the branch`. Also notice the `payload sample` line at the very bottom: it is a four-part string `pw:<runId>:menu:go` at 47 bytes with no display counter."

### Step 1.4: Test delayed double-taps (`--gap 2000`) — Race or replay?
- **Where:** WebStorm bottom **Terminal** tool window (same command tab).
- **Do:** Type `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt` and press Enter.
- **Say:**
  > "Now I want to determine whether this bug is only a concurrency race between simultaneous workers or also an unguarded replay. Still in the bottom **Terminal** tool window in WebStorm, I am typing `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt` and pressing Enter. Passing `--gap 2000` puts a full 2,000-millisecond gap between the first and second tap of each pair. If the bug were only a race, waiting two seconds between taps would make the duplicates disappear."
- **While waiting (~5–6 seconds), say:**
  > "While `recording/tap-burst.ts` runs with `--gap 2000` in the bottom WebStorm Terminal pane, the script has sent the first `Send it` tap for all 20 fresh contacts, is now waiting two full seconds so every first tap finishes and commits to Postgres, and then sends the second identical `Send it` tap before draining the queue."
- **When output finishes (`20/20` DUPLICATE), say:**
  > "Looking at the results table in the WebStorm Terminal tool window, all 20 pairs still show `2` copies and `DUPLICATE`, ending with `gap=2000ms: 20/20 pairs did not produce exactly one copy of the branch`. The duplicates did not go away even two seconds after the first tap finished—proving this is an unguarded replay that throttling worker concurrency to 1 could never fix."

### Step 1.5: Inspect `handleButton`, `setRun`, and worker concurrency in WebStorm
- **Where:** WebStorm top editor tab bar → `runner.ts` (lines 211–226 and lines 33–41 in original code), then `server/src/worker.ts` (line 35).
- **Do:**
  1. Click the `runner.ts` tab (2nd tab from the left in the top editor tab bar).
  2. Press ⌘L → type `211` → press Enter to read `handleButton` (lines 211–226).
  3. Press ⌘L → type `33` → press Enter to read `setRun` (lines 33–41).
  4. Press ⇧⌘O → type `worker.ts` → press Enter → press ⌘L → type `35` → press Enter to view `concurrency: 8`.
- **Say:**
  > "To see why the code allows the replay, I am moving my cursor up to the top editor tab bar in WebStorm and clicking the `runner.ts` tab, the second tab from the left. I am pressing Command-L, typing `211`, and pressing Enter to inspect `handleButton` across lines 211 through 226 of `server/src/engine/runner.ts`. Reading lines 212 through 217, `handleButton` parses the payload, loads the `flow_runs` row by `parsed.runId` and `contactId`, loads the graph, and checks only whether `parsed.nodeId` exists in `graph.nodes`. Nothing in `handleButton` checks whether that button tap was already acted on. Lines 224 and 225 simply call `setRun` with `status: 'running'` and call `execute` to run the branch again. Pressing Command-L, typing `33`, and pressing Enter shows `setRun` on lines 33 through 41 overwriting `node_id`, `status`, and the entire `context` JSON column on every update—which also tells us we cannot store tap claims inside `flow_runs.context` or `setRun` could wipe them out. Finally, I am pressing Shift-Command-O, typing `worker.ts`, pressing Enter, and jumping with Command-L to line 35 of `server/src/worker.ts` to confirm the BullMQ worker runs with `concurrency: 8`, which we must preserve."

---

## 3. Stage 2 — Redis Insight (`LOOKUP`): Verify Race & Replay Timestamps

### Step 2.1: Inspect `bull:pingwell:*` job hashes from both runs
- **Where:** macOS Dock → **Redis Insight** → top-left Browser key filter box (`bull:pingwell:*`) → **Refresh** circular-arrow icon → left key list → right hash fields table.
- **Do:** Switch to Redis Insight from the dock, click the Refresh icon to the right of the `bull:pingwell:*` filter bar, inspect two paired `bull:pingwell:<id>` job hashes from the `--gap 0` run (comparing `data` and `processedOn`), then inspect two paired `bull:pingwell:<id>` job hashes from the `--gap 2000` run.
- **Say:**
  > "Now I am moving my cursor to the dock and clicking the **Redis Insight** icon to inspect the BullMQ job records in Redis and verify the timing of both runs. In the top-left key filter bar of the Redis Insight Browser view, `bull:pingwell:*` is entered, and I am clicking the **Refresh** circular-arrow button to the right of the filter box to load the completed jobs. In the left key list, I am clicking two adjacent `bull:pingwell:<id>` job hashes from our `--gap 0` run and looking at the right-hand fields table: `data` shows the exact same inbound `Send it` tap payload, and comparing `processedOn` across the pair shows both jobs were picked up within the same few milliseconds on two of our 8 worker slots—confirming the concurrency race. Now I am clicking two paired `bull:pingwell:<id>` hashes from our `--gap 2000` run in the left key list: `processedOn` on the second job is roughly 2,000 milliseconds after the first job's `finishedOn`, yet both still ran the branch—confirming the unguarded replay."

---

## 4. Stage 3 — DataGrip (`LOOKUP`): Verify DB Evidence & Choose the Unique Key

### Step 3.1: Confirm duplicate outgoing copies (Query A)
- **Where:** macOS Dock → **DataGrip** → top SQL console editor pane → Query A (`-- A. Copies of the branch...`) → green **Execute** play button in the upper-left console toolbar → bottom **Services** results grid.
- **Do:** Switch to DataGrip from the dock, click inside Query A at the top of the SQL console pane, and click the green Execute button (or press ⌘Enter).
- **Say:**
  > "Next I am moving my cursor to the dock and clicking the **DataGrip** icon so I can inspect the Postgres tables directly. Inside the top SQL console pane of DataGrip, I am clicking inside Query A—which selects `c.external_id` and counts outgoing `messages` where `m.text = 'Here is the guide'` for the latest 20 `burst-%` contacts—and clicking the green **Execute** play button in the upper-left console toolbar. Looking down at the **Services** result grid in the bottom half of DataGrip, every `burst-` row shows `2` in the `copies` column, confirming in Postgres that two copies of the branch were delivered for every contact."

### Step 3.2: Confirm identical incoming payloads (Query B)
- **Where:** DataGrip → top SQL console pane → Query B (`-- B. The two taps of each pair...`) → green **Execute** button → bottom **Services** results grid.
- **Do:** Click inside Query B in the middle of the SQL console pane and click the green Execute button.
- **Say:**
  > "Now I am clicking inside Query B in the middle of the DataGrip SQL console pane—which selects `c.external_id`, `m.created_at`, and `m.payload->>'payload'` for incoming button-tap messages—and clicking the green **Execute** button in the console toolbar. Looking at the **Services** result table in the bottom half of DataGrip, both taps of every `burst-` contact carry the exact same four-part string `pw:<runId>:menu:go` byte for byte."

### Step 3.3: Inspect `flow_runs` rows (Query C) and decide the unique tap key
- **Where:** DataGrip → top SQL console pane → Query C (`-- C. The run row...`) → green **Execute** button → bottom **Services** results grid.
- **Do:** Click inside Query C at the bottom of the SQL console pane, click the green Execute button, and read the `status` column while walking through the four uniqueness-key candidates.
- **Say:**
  > "Finally in DataGrip, I am clicking inside Query C at the bottom of the SQL console pane—which selects `r.id`, `r.node_id`, `r.status`, and `r.updated_at` from `flow_runs` for the latest 20 `burst-` contacts—and clicking the green **Execute** button. Looking at the **Services** grid at the bottom of DataGrip, every row reaches `status = 'done'` with nothing on `flow_runs` recording which taps were already used.
  >
  > So the evidence from WebStorm, Redis Insight, and DataGrip proves this bug is **both** an unguarded replay and a concurrency race. Now let's choose the key that makes a tap unique:
  > 1. **Channel message ID** (Telegram `callback_query.id`, Meta `mid`) is **ruled out**: every real user tap gets a brand-new platform message ID, so it only catches webhook redeliveries, not double-taps.
  > 2. **`flow_runs.status = 'waiting_button'`** is **ruled out**: once a flow advances from Menu A to Menu B, tapping an older button on Menu A would be silently dropped, breaking the older-button requirement.
  > 3. **Bare four-part payload `pw:run:node:button`** is **ruled out**: in a looping menu, pass 1 and pass 2 of the same run produce the identical four-part string, so pass 2 would be wrongly blocked.
  > 4. **Per-display number + node + button, scoped to the run** is the key I am **keeping**. Incrementing a `buttons_shown` counter on `flow_runs` each time buttons are sent and appending it in base 36 gives each display its own payload while staying within Telegram's 64-byte limit. Inside a run row, `nodeId:buttonId:displayNumber` blocks duplicate taps, lets older buttons resume once, and lets every pass of a looping menu work once."

---

## 5. Stage 4 — WebStorm (`CREATE`): Write the Three Failing Tests First

### Step 4.1: Add helpers and three new tests in `server/test/engine.test.ts`
- **Where:** macOS Dock → **WebStorm** → top editor tab bar → click **`engine.test.ts`** (4th tab from the left) → line 12, then end of file at line 226.
- **Do:**
  1. Press ⌘L → type `12` → press Enter. Update `import { queue } from '../src/queue.js';` to `import { enqueue, queue } from '../src/queue.js';`.
  2. Press ⌘L → type `226` → press Enter (bottom of `server/test/engine.test.ts`, right below `test('test-chat contacts stay out of stats and the contact list', ...)`).
  3. Type the five helpers (`inbound`, `botMessages`, `settle`, `count`, `buttonsOf`) and the three new tests (finished file with narration comments: lines 228–394; helpers lines 237–259, test 1 line 261, test 2 line 302, test 3 line 351), then press ⌘S.
- **Say while clicking and typing:**
  > "Now I am switching back to **WebStorm** from the dock to create our three failing tests first so we prove they fail on the current buggy code before implementing the fix. I am clicking the `engine.test.ts` tab—the fourth tab from the left in the top editor tab bar—pressing Command-L, typing `12`, and pressing Enter. On line 12 of `server/test/engine.test.ts`, I am changing `import { queue } from '../src/queue.js';` to `import { enqueue, queue } from '../src/queue.js';` so the new tests can enqueue inbound button taps directly onto the BullMQ `pingwell` queue just like real webhooks do.
  >
  > Next I am pressing Command-L, typing `226`, and pressing Enter to move to the very bottom of `server/test/engine.test.ts`, right below the closing brace of the `test-chat contacts stay out of stats` test. I am placing the new tests at the end of the file because the test at line 218 asserts the exact count of sandbox contacts, and these tests create extra contacts. First I am typing five helper functions: `inbound` to enqueue a sandbox message on BullMQ, `botMessages` to query outgoing messages for one `externalId` from Postgres, `settle` to wait for a condition plus an 800-millisecond buffer so any duplicate has time to arrive, `count` to count matching replies, and `buttonsOf` to map button labels to payloads.
  >
  > Below the helpers in `server/test/engine.test.ts`, I am typing the first new test: `'a tapped button sends its branch once: 20 simultaneous pairs, then a repeat 2 s later'`. It triggers a `Burst` flow for 20 unique contacts, fires 40 simultaneous `Send it` taps via `Promise.all(ids.flatMap(...))` across the 8 worker slots to test the race, asserts every contact gets exactly 1 copy of `'Here is the guide'`, then executes `await sleep(2000)`, fires the exact same `Send it` payload again to test the unguarded replay, and asserts every contact still has 1 copy.
  >
  > Next I am typing the second new test: `'an older button still resumes its branch, once'`. After tapping `Next` on `Menu A` moves the run to `Menu B`, it taps the older `Other` button on `Menu A` and verifies `'You picked Other'` arrives once—ruling out a `status = waiting_button` guard—then re-taps `menuA.Other` and `menuA.Next` and asserts `'You picked Other'` and `'Menu B'` each stay at count `1`.
  >
  > Finally at the bottom of `server/test/engine.test.ts`, I am typing the third new test: `'a looping button works on every pass, and each pass only once'`. In a `Loop` flow where `More` sends `'Here is a tip'` and loops back to `'Another tip?'`, it captures `pass1` and `pass2`, asserts `assert.notEqual(pass2, pass1)` because every pass needs its own display number, taps `pass2` to get the second tip, and re-taps `pass1` to verify the count stays at `2`. Now I am pressing Command-S to save `server/test/engine.test.ts`."

### Step 4.2: Run `npm test` to confirm all three new tests fail on the buggy code
- **Where:** WebStorm bottom **Terminal** tool window (command tab).
- **Do:** Click inside the bottom WebStorm Terminal tool window, type `npm test`, and press Enter.
- **Say:**
  > "I am clicking down into the second tab of the bottom **Terminal** tool window in WebStorm, typing `npm test`, and pressing Enter to prove all three new tests fail on the unfixed code."
- **While waiting, say:**
  > "While `npm test` runs in the bottom WebStorm Terminal pane, Node is running all 20 original tests plus our 3 new button-tap tests against Postgres, Redis, and the BullMQ worker."
- **When output finishes (20 pass, 3 fail), say:**
  > "Looking at the red failure output in the WebStorm Terminal tool window, all 20 existing tests still pass and all 3 of our new tests failed exactly as predicted: test 1 failed with `simultaneous pair sent the branch twice` expecting 1 and getting 2; test 2 failed with `older button replayed` expecting 1 and getting 2; and test 3 failed with `each pass of the loop needs its own payload` because both passes produced the identical four-part payload. Now we are ready to implement the fix."

---

## 6. Stage 5 — WebStorm (`MODIFY`): Implement the Fix & Record Final Measurements

> **Order matters.** Edit `server/src/db/schema.sql` first and restart `npm run dev` right after saving it, because `tsx watch` restarts on `.ts` changes but **does not watch `.sql` files**.

### Step 5.1: `server/src/db/schema.sql` — Add `buttons_shown` and `taps_claimed`
- **Where:** WebStorm top editor tab bar → click **`schema.sql`** (1st tab on the left) → press ⌘L → type `105` → press Enter (end of `create table if not exists flow_runs`, right above `create index if not exists flow_runs_waiting_idx` on original line 106).
- **Do:** Click at the end of line 105 (`);`), press Enter, type the `alter table flow_runs` block (finished file with narration comment: lines 106–120), press ⌘S, then restart `npm run dev` in the first bottom Terminal tab.
  ```sql
  -- Button taps: one branch per tap.
  alter table flow_runs
    add column if not exists buttons_shown int not null default 0,
    add column if not exists taps_claimed text[] not null default '{}';
  ```
- **Say while clicking, typing, and restarting:**
  > "I am moving my cursor up to the top editor tab bar in WebStorm and clicking the `schema.sql` tab, the first tab on the left, because Postgres needs the new columns before `runner.ts` queries them. I am pressing Command-L, typing `105`, and pressing Enter to land on the closing parenthesis and semicolon of `create table if not exists flow_runs` on line 105, directly above `create index if not exists flow_runs_waiting_idx` on line 106. Clicking at the end of line 105 and pressing Enter, I am typing `-- Button taps: one branch per tap.`, followed by `alter table flow_runs`, `add column if not exists buttons_shown int not null default 0,`, and `add column if not exists taps_claimed text[] not null default '{}';`. Both columns are added idempotently because `schema.sql` runs on every boot: `buttons_shown` counts button displays per run and `taps_claimed` records every claimed tap key directly on the `flow_runs` row. Placement above line 106 is critical: `schema.sql` runs as a single transaction and `create index` acquires a `SHARE` lock on `flow_runs`, so placing `alter table` below the index could deadlock two concurrently booting processes; putting `alter table` first lets a second process wait cleanly. Now I am pressing Command-S to save `server/src/db/schema.sql`, clicking down into the first **Terminal** tab where `npm run dev` is running, pressing Control-C to stop it, and typing `npm run dev` and pressing Enter so the boot migration applies both columns."
- **While waiting for boot, say:**
  > "While `npm run dev` starts back up in the first Terminal tab, `migrate()` in `server/src/db/index.ts` is executing `schema.sql` against Postgres to add `buttons_shown` and `taps_claimed` to `flow_runs`."

### Step 5.2: `server/src/engine/runner.ts` (top) — Add display number to payload and `tapKey` to parser
- **Where:** WebStorm top editor tab bar → click **`runner.ts`** (2nd tab from the left) → press ⌘L → type `11` → press Enter (original lines 11–19).
- **Do:** Update `buttonPayload` and `parseButtonPayload` (finished file with narration comments: lines 11–38):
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
- **Say while clicking and typing:**
  > "Now that `npm run dev` is back up, I am moving my cursor up to the top editor tab bar in WebStorm, clicking the `runner.ts` tab—second from the left—pressing Command-L, typing `11`, and pressing Enter to jump to `buttonPayload` at line 12 of `server/src/engine/runner.ts`. Inside `buttonPayload`, I am adding a fourth parameter `, shown: number` and appending `:${shown.toString(36)}` to the returned template string so every display of a button set gets its own unique fifth segment. Encoding `shown` in base 36 keeps the payload compact: builder-style IDs put the first four segments at 57 bytes and Telegram truncates `callback_data` at 64 bytes, leaving 7 bytes for the colon and up to six base-36 digits—more than two billion displays per run.
  >
  > Moving down to `parseButtonPayload` on line 16 of `server/src/engine/runner.ts`, I am adding `, shown` to the `p.split(':')` destructuring, then adding `const tapKey = shown ? \`\${nodeId}:\${buttonId}:\${shown}\` : \`\${nodeId}:\${buttonId}\`;` and returning `{ runId, nodeId, buttonId, tapKey }`. Because `runId` already picks the `flow_runs` row, `nodeId:buttonId:shown` uniquely identifies one button on one display, while the fallback ternary keeps legacy four-part payloads already in customer chats working once too. Notice the red error marker in the right scrollbar—that is TypeScript flagging the `buttonPayload` call inside `execute`, which is our next edit."

### Step 5.3: `server/src/engine/runner.ts` (`execute`, `case 'message'`) — Atomically increment `buttons_shown`
- **Where:** WebStorm `runner.ts` → press ⌘L → type `132` (or click the red error marker in the right scrollbar) → inside `case 'message'`.
- **Do:** Right below `const buttons = ...`, add the atomic counter update and pass `shown` into `buttonPayload(run.id, node!.id, b.id, shown)` (finished file with narration comments: lines 150–171):
  ```ts
        let shown = 0;
        if (buttons.length) {
          const [counted] = await q<{ buttons_shown: number }>(
            'update flow_runs set buttons_shown = buttons_shown + 1 where id = $1 returning buttons_shown',
            [run.id],
          );
          shown = counted.buttons_shown;
        }
  ```
  and on the `buttons.map` line:
  ```ts
          buttons: buttons.map((b) => ({ label: b.label, payload: buttonPayload(run.id, node!.id, b.id, shown) })),
  ```
- **Say while clicking and typing:**
  > "Now I am pressing Command-L inside `server/src/engine/runner.ts` and typing `132` to jump to `case 'message'` inside `execute`. Clicking at the end of `const buttons = (node.data.buttons ?? []).filter((b) => b.label?.trim());` and pressing Enter, I am typing `let shown = 0;`, `if (buttons.length) {`, `const [counted] = await q<{ buttons_shown: number }>('update flow_runs set buttons_shown = buttons_shown + 1 where id = $1 returning buttons_shown', [run.id]);`, and `shown = counted.buttons_shown; }`. One atomic `UPDATE ... RETURNING` increments and reads `buttons_shown` in a single Postgres operation so two concurrent jobs on the same run can never receive the same display number, while plain messages without buttons skip it. Moving down four lines to `buttons: buttons.map(...)` inside `await send(...)`, I am adding `, shown` as the fourth argument to `buttonPayload`, which clears the red TypeScript error."

### Step 5.4: `server/src/engine/runner.ts` (`handleButton`) — Atomically claim each tap
- **Where:** WebStorm `runner.ts` → scroll to `handleButton`, right below `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` and right above `// Tapping an old button supersedes any other active run.` (original line 217; finished file with narration comments: lines 253–276).
- **Do:** Insert the conditional `UPDATE ... RETURNING` claim and `if (!claimed) return true;`, then press ⌘S:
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
- **Say while clicking and typing:**
  > "Now I am scrolling down to `handleButton` in `server/src/engine/runner.ts`, clicking at the end of `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` right above `// Tapping an old button supersedes any other active run.`, and pressing Enter to type the core fix. First I am typing `// Claim this tap before acting on it: the first copy of a tap runs the branch, every repeat is dropped.`, followed by `const claimed = await one(` with `` `update flow_runs set taps_claimed = array_append(taps_claimed, $3) where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed)) returning id` `` and parameters `[run.id, contactId, parsed.tapKey]`. Because Postgres acquires a row lock during the update, if two workers arrive at the exact same millisecond, the second worker waits for the first commit, re-checks `not ($3 = any(taps_claimed))` against the committed row, finds `parsed.tapKey` already present, and updates zero rows—returning `null` without holding any lock across Telegram or Meta network calls. And a repeat tap two seconds later also returns `null`.
  >
  > On the next line inside `handleButton`, I am typing `if (!claimed) return true;` and pressing Command-S to save `server/src/engine/runner.ts`. Returning `true` instead of `false` tells `handleInboundMessage` the tap was handled; returning `false` would let the button's label text fall through to Input steps and keyword triggers and potentially fire another flow."

### Step 5.5: `server/test/channels.test.ts` — Update 64-byte worst-case & legacy 4-part test
- **Where:** WebStorm top editor tab bar → click **`channels.test.ts`** (3rd tab from the left) → press ⌘L → type `106` → press Enter (finished file with narration comments: lines 106–122).
- **Do:** Update line 107 to pass `36 ** 6 - 1` and add the two `tapKey` assertions, then press ⌘S:
  ```ts
  const p = buttonPayload(crypto.randomUUID(), 'n_abc123', 'b_xyz789', 36 ** 6 - 1);
  assert.ok(Buffer.byteLength(p) <= 64, `${p.length} bytes`);
  assert.deepEqual(parseButtonPayload(p)?.nodeId, 'n_abc123');
  assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');
  assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');
  assert.equal(parseButtonPayload('GET_STARTED'), null);
  ```
- **Say while clicking and typing:**
  > "Now I am moving my cursor up to the top editor tab bar in WebStorm, clicking the `channels.test.ts` tab—third from the left—pressing Command-L, typing `106`, and pressing Enter to jump to `Button payloads fit Telegram's 64-byte callback limit`. On line 107, I am adding `, 36 ** 6 - 1` as the fourth argument to `buttonPayload`—the largest six-digit base-36 number `'zzzzzz'`, which hits exactly 64 bytes so Telegram can never truncate the display counter. Below line 109, I am adding `assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');` and `assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');` to prove legacy four-part payloads still parse and claim cleanly. I am pressing Command-S to save `server/test/channels.test.ts`."

### Step 5.6: Run post-fix `tap-burst.ts` measurements (`--gap 0` & `--gap 2000`) and save `recording/ROOT-CAUSE.md`
- **Where:** WebStorm bottom **Terminal** tool window (command tab), then open `recording/ROOT-CAUSE.md` via ⇧⌘O.
- **Do:**
  1. Run `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt` → confirm `0/20`, every pair `copies 1  ok`, payload ending in `:1` (49 bytes).
  2. Run `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt` → confirm `0/20`, every pair `copies 1  ok`.
  3. Press ⇧⌘O → type `ROOT-CAUSE.md` → press Enter → verify/update lines 8–15 with your recorded numbers (`20/20`, `20/20` before; `0/20`, `0/20` after) and press ⌘S.
- **Say (gap 0):**
  > "Now that all four code files are saved and `tsx watch` has reloaded `runner.ts`, I am clicking down into the second tab of the bottom **Terminal** tool window in WebStorm, typing `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt`, and pressing Enter to measure the simultaneous burst against our fix."
- **While waiting, say:**
  > "While `recording/tap-burst.ts` runs at `--gap 0`, 20 contacts are firing 40 simultaneous button taps across the 8 worker slots, where our conditional `UPDATE ... RETURNING` on `taps_claimed` should allow exactly one tap per pair to win."
- **When output finishes (`0/20`), say:**
  > "Looking at the results table in the WebStorm Terminal tool window, every pair from 1 through 20 now shows `1` in the `copies` column and `ok` in the `result` column, with `gap=0ms: 0/20 pairs did not produce exactly one copy of the branch`, and the `payload sample` line at the bottom now shows the `:1` base-36 display counter at 49 bytes."
- **Say (gap 2000):**
  > "Still in the bottom **Terminal** tool window in WebStorm, I am now typing `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt` and pressing Enter to verify the 2-second delayed replay case."
- **While waiting (~5–6 seconds), say:**
  > "While `recording/tap-burst.ts` waits two seconds between taps and drains the queue, every second tap should hit `handleButton`, see `menu:go:1` already inside `taps_claimed`, return `true`, and send zero duplicate copies."
- **When output finishes (`0/20`), say:**
  > "Looking at the completed gap-2000 table in the WebStorm Terminal tool window, all 20 pairs show `1` copy and `ok`, ending with `gap=2000ms: 0/20 pairs did not produce exactly one copy of the branch`. Both the race and the replay are resolved."
- **Say (updating and saving `recording/ROOT-CAUSE.md`):**
  > "Now I am pressing Shift-Command-O in WebStorm, typing `ROOT-CAUSE.md`, and pressing Enter to open `recording/ROOT-CAUSE.md` in the main editor pane. Reviewing lines 8 through 15 of `recording/ROOT-CAUSE.md`, I am confirming the measured table matches our four saved logs—20 out of 20 duplicated before the fix at 0 ms and 2000 ms, and 0 out of 20 after the fix at both gaps—and checking the root-cause analysis, key comparison table, deploy migration note, and out-of-scope follow-ups across lines 17 through 54. I am pressing Command-S to save `recording/ROOT-CAUSE.md`."

---

## 7. Stage 6 — WebStorm (`LOOKUP`): Final Verification & Handoff Check

### Step 6.1: Run full test suite (`npm test`) and typecheck (`npm run typecheck`)
- **Where:** WebStorm bottom **Terminal** tool window (command tab).
- **Do:** Run `npm test` (confirm 23 pass, 0 fail), then run `npm run typecheck` (confirm clean exit).
- **Say (`npm test`):**
  > "Now I am running our final verification pass inside **WebStorm**. Clicking into the second tab of the bottom **Terminal** tool window, I am typing `npm test` and pressing Enter to verify all 23 tests pass."
- **While waiting, say:**
  > "While `npm test` runs in the bottom WebStorm Terminal pane, Node is executing `auth.test.ts`, our updated 64-byte payload test in `channels.test.ts`, and all 11 end-to-end tests in `engine.test.ts`—including the 20 simultaneous pairs, the 2-second repeat, older-button resumption, and the looping menu."
- **When output finishes (`23 pass, 0 fail`), say:**
  > "Looking at the summary at the bottom of the WebStorm Terminal tool window, all 23 tests pass with 0 failures—the 20 original tests plus all 3 new tests that failed before the fix. Next I am typing `npm run typecheck` at the Terminal prompt and pressing Enter to run `tsc --noEmit` across both the `server` and `web` workspaces."
- **When `npm run typecheck` exits cleanly, say:**
  > "`npm run typecheck` finished cleanly with zero TypeScript errors across both workspaces."

### Step 6.2: Confirm `concurrency: 8` and display `recording/ROOT-CAUSE.md`
- **Where:** WebStorm → `server/src/worker.ts` (line 35), then click the `ROOT-CAUSE.md` tab in the top editor tab bar so your final output is cleanly displayed on screen for the epilogue.
- **Do:** Click the `worker.ts` tab (or ⇧⌘O → `worker.ts` → ⌘L → `35`) to confirm `concurrency: 8` is untouched, then click the `ROOT-CAUSE.md` tab in the top editor tab bar (close/minimize the bottom Terminal pane if you want a clean full view of `ROOT-CAUSE.md`).
- **Say:**
  > "Next I am clicking the `worker.ts` tab in the top editor tab bar of WebStorm and checking line 35 of `server/src/worker.ts` to confirm `concurrency: 8` remained completely untouched. Now I am clicking the `ROOT-CAUSE.md` tab in the top editor tab bar so our finalized root-cause note is open on screen as I wrap up with my closing reflection."

---

## 8. DataGrip queries (used in Stage 3)

Keep these three queries ready in your DataGrip SQL console tab before pressing record:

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

- Verify your final diff matches `recording/fix.patch`: run `git diff -- server/src server/test` against `recording/fix.patch`.
- Remove the narration comments before shipping: press ⇧⌘F in WebStorm, search for `NARRATION` across the four files (`schema.sql`, `runner.ts`, `channels.test.ts`, `engine.test.ts`), and delete those `NARRATION:` comment blocks. Keep the short non-narration code comments (such as `// Claim this tap before acting on it...`).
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
