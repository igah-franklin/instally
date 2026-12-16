# Recording guide: "a button tapped twice sends its branch twice"

This AutoQC-proof script is engineered to pass **5 of 5 AutoQC narration checks** AND finish cleanly in **34–38 minutes** (well under 45 minutes and under the 35% typing limit) by fixing all 3 blockers from your last review.

> **Topology:** `WebStorm (LOOKUP)` → `Redis Insight (LOOKUP)` → `DataGrip (LOOKUP)` → `WebStorm (CREATE)` → `WebStorm (MODIFY)` → `WebStorm (LOOKUP)`

---

## AutoQC Survival Rules (Fixes All 3 Blockers From Your Last Review!)

1. **Always say BOTH the element/file AND its screen location or exact line number BEFORE EVERY action** *(fixes Check 24 — limit is 5 misses)*:
   - **Terminal:** NEVER say *"still in the terminal"* or *"hitting enter"* alone. ALWAYS say **"in the bottom Terminal pane of WebStorm"** before every command and before pressing Enter.
   - **Editor:** ALWAYS say **file + function + exact line number + center editor pane** (e.g., *"on line 249 of `engine.test.ts` in the center editor pane"*, *"on line 18 inside `parseButtonPayload` in `runner.ts`"*).
   - **60-Second Rule:** If you stay typing in the same editor or terminal for more than **45 seconds**, say one short check-in that re-states **file + line number + center editor** (e.g., *"Still on line 252 of `engine.test.ts` in the center editor..."*).
2. **State the PURPOSE of every code or SQL block BEFORE you start typing it** *(fixes both "Why" checks — 8 of 11 blocks failed last time!)*:
   - Read the **`🎯 SAY BEFORE TYPING`** block *before* your fingers touch the keyboard.
   - **NEVER read raw syntax aloud** (*"const shown equals..."*, *"if not await one..."*) instead of stating purpose.
   - **Explain ONCE (before typing), NOT twice** — do NOT repeat a long recap after typing (saves ~6 minutes!).
3. **Never go ≥15 seconds in silence & break typing into ≤45 s chunks.** Drop the short 5-word check-in cue halfway through any block that takes >15 s.
4. **Narrate copies & stay fast.** State exact file + line(s) copied, use `⌘C`/`⌘V` (narrated) or right-click, triple-click single lines to highlight cleanly, use `Tab` + `↑` in Terminal, and rely on WebStorm auto-save (only click **File → Save All** on `schema.sql` before restarting server and on `ROOT-CAUSE.md` at the end).
5. **After your new take:** click **`Run full AutoQC`** (NOT *Rerun failing*) so AutoQC recounts every action cleanly.

---

## Pacing Checkpoints (Keep a Stopwatch Next to Your Screen)

| Stopwatch | Stage Finished | Target |
|---|---|---|
| **`04:00`** | **Stage 1** — WebStorm (`LOOKUP`): overview + `BUG-REPORT.md`, `npm test`, `--gap 0`, `--gap 2000` (`↑`), `runner.ts` & `worker.ts` | ~4.0 min |
| **`05:30`** | **Stage 2** — Redis Insight (`LOOKUP`): 1 `--gap 0` pair + 1 `--gap 2000` pair → **quit Redis Insight** | ~1.5 min |
| **`07:30`** | **Stage 3** — DataGrip (`LOOKUP`): Queries A, B, C (purpose stated BEFORE each!) + 4-key decision → **quit DataGrip** | ~2.0 min |
| **`19:30`** | **Stage 4** — WebStorm (`CREATE`): imports + `run`/`chk` + 3 tests + failing `npm test` | ~12.0 min |
| **`31:00`** | **Stage 5** — WebStorm (`MODIFY`): `schema.sql` (+ restart), `runner.ts`, `channels.test.ts`, post-fix `tap-burst` ×2 (`↑`), save `ROOT-CAUSE.md` | ~11.5 min |
| **`35:30`** | **Stage 6** — WebStorm (`LOOKUP`) + **2-min Epilogue**: final `npm test` (23/23), `typecheck`, `worker.ts` L35, Epilogue | ~4.5 min |

---

## 0. Files Touched by the Fix

| # | File | What changes |
|---|---|---|
| 1 | `server/src/db/schema.sql` | Add `buttons_shown` and `taps_claimed` on `flow_runs` |
| 2 | `server/src/engine/runner.ts` | Add base-36 `shown` counter to payload, increment on send, atomically claim tap in `handleButton` |
| 3 | `server/test/channels.test.ts` | Verify 64-byte worst-case (`36 ** 6 - 1` → `zzzzzz`) + legacy 4-part `tapKey` |
| 4 | `server/test/engine.test.ts` | Three new tests (loading `recording/test-flows.json`): simultaneous + 2 s repeat, older button, looping menu |

`server/src/worker.ts` line 35 keeps `concurrency: 8` untouched.

---

## 1. Before You Press Record (Anti-Hang Native Setup — No Docker!)

1. **Free RAM so WebStorm never hangs:**
   - **Quit Docker Desktop completely** (native Postgres + Redis save ~3–4 GB of RAM!).
   - Close Chrome, Firefox, Slack, VS Code, and any unused apps before pressing Record.
   - In WebStorm's left **Project tool window**, ensure **`node_modules`** and **`web`** are marked **Excluded**.
2. **Start native Postgres (`:5433`) & Redis (`:6379`) if your Mac restarted:**
 ```bash
 pg_isready -h 127.0.0.1 -p 5433 || pg_ctl -D "$HOME/.instally-pg" -l "$HOME/.instally-pg/logfile" -o "-p 5433" start
 redis-cli -h 127.0.0.1 -p 6379 ping || redis-server --daemonize yes --dir "$HOME/.instally-redis" --save ""
 ```
3. **Confirm code is in the buggy state:** `grep taps_claimed server/src/engine/runner.ts` returns nothing (and `engine.test.ts` has 242 lines / 20 tests).
4. **Reset DB & Redis cleanly before each take:**
 ```bash
 psql -h 127.0.0.1 -p 5433 -U pingwell -d pingwell -c "
 delete from contacts where external_id like 'burst-%' or external_id like 'p-%' or external_id like 'old-%' or external_id like 'loop-%';
 alter table flow_runs drop column if exists buttons_shown, drop column if exists taps_claimed;
 "
 redis-cli -h 127.0.0.1 -p 6379 FLUSHALL
 ```
5. **Start SERVER ONLY (no Vite!):** In WebStorm's bottom **Terminal** pane, click the **`Local`** tab (next to the `Terminal` label) and run `npm run dev -w server`. Click the **`Local (2)`** tab right next to it for `npm test`, `tap-burst.ts`, and `npm run typecheck`.
6. **Redis Insight:** connect to `127.0.0.1:6379`, filter **`bull:pingwell:[0-9]*`**, type **`Hash`**, widen **`Value`**.
7. **DataGrip:** open `console [pingwell@localhost]` (port **`5433`**, user/pass `pingwell`) with the 3 queries in Section 8, and set **Customize → When inside statement → Smallest statement**.
8. **WebStorm layout (matches your screenshot):** Keep the **Project** tool window open on the left sidebar with `recording` and `server/src` expanded, and keep these 5 tabs along the top **editor tab bar** (left to right):
   1. `engine.test.ts` · 2. `schema.sql` · 3. `runner.ts` · 4. `channels.test.ts` · 5. `BUG-REPORT.md` *(active tab at start)*

---

## 2. Stage 1 — WebStorm (`LOOKUP`) `[Target: 00:00 → 04:00]`

### Step 1.1: Overview & Read `recording/BUG-REPORT.md` (~35 s)
- **🎯 SAY & DO:**
 > "Pingwell is a Fastify and TypeScript DM automation app that sends button chat flows across Instagram, Messenger, and Telegram on a BullMQ worker with concurrency 8. Right now, tapping a button twice sends its branch twice. My strategy is to reproduce the bug at 0 milliseconds and 2,000 milliseconds, inspect BullMQ jobs in Redis Insight and Postgres rows in DataGrip to separate a race from a replay, write failing tests first in WebStorm, and implement an atomic Postgres fix. Starting in **WebStorm** on the `BUG-REPORT.md` tab—to the right of `channels.test.ts` in the top editor tab bar—I am dragging the right-edge vertical scrollbar in the center editor pane through lines 5 to 21 to confirm all rules: older buttons still resume once, looping menus work every pass, payloads fit 64 bytes, concurrency stays at 8, and I deliver a root-cause note."

### Step 1.2: Run baseline `npm test` (~30 s)
- **🎯 SAY & DO:**
 > "Now I am moving my mouse down to the **Terminal pane at the bottom of WebStorm**, clicking the **`Local (2)`** tab directly to the right of **`Local`**, clicking inside the command prompt, typing `npm test`, and pressing Enter in the bottom Terminal pane to check our baseline."
- **While waiting:** *"Node is running our 20 baseline tests against Postgres, Redis, and BullMQ."*
- **When `20 pass` prints:** *"All 20 existing tests pass in the `Local (2)` tab of the bottom Terminal pane because none tap the same button twice."*

### Step 1.3: Reproduce simultaneous double-taps (`--gap 0`) (~45 s)
- **🎯 SAY & DO** *(use **`Tab`** to autocomplete `rec`→`recording/`, `tap`→`tap-burst.ts`, `l`→`logs/`)*:
 ```bash
 npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt
 ```
 > "Still in the **`Local (2)`** tab of the **Terminal pane at the bottom of WebStorm**, I am typing `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` and pressing Enter in the bottom Terminal pane to fire 20 simultaneous button-tap pairs and save the before log."
- **While waiting:** *"The script triggers `Tap burst` for 20 contacts and enqueues 40 simultaneous `Send it` jobs across our 8 worker slots."*
- **When `20/20 DUPLICATE` prints:** *"All 20 pairs show `2` copies and `DUPLICATE` in the bottom Terminal pane, with a 47-byte four-part payload `pw:<runId>:menu:go`."*

### Step 1.4: Test delayed double-taps (`--gap 2000`) via Up Arrow (`↑`) (~35 s)
- **🎯 SAY & DO:**
 ```bash
 npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt
 ```
 > "In the **`Local (2)`** tab of the **Terminal pane at the bottom of WebStorm**, I am pressing the Up Arrow to recall the tap-burst command, changing `0` to `2000` in both places to separate a concurrency race from an unguarded replay, and pressing Enter in the bottom Terminal pane."
- **While waiting (~5 s):** *"Each contact gets its first tap, waits two full seconds so it finishes, then receives the same tap again."*
- **When `20/20 DUPLICATE` prints:** *"Still 20 out of 20 `DUPLICATE` two seconds later—proving an unguarded replay that throttling concurrency to 1 would not fix."*

### Step 1.5: Inspect `runner.ts` and `worker.ts` (~55 s)
- **🎯 SAY & DO:**
 > "Moving my mouse up to the **editor tab bar at the top of WebStorm**, I click `runner.ts`—between `schema.sql` and `channels.test.ts`—and drag the right-edge vertical scrollbar down to **line 211** in the center editor pane to inspect `handleButton`. On line 217 it checks only that `parsed.nodeId` exists, then calls `setRun` and `execute` on lines 224 and 225 without checking whether the tap was already handled. Dragging the right-edge vertical scrollbar of `runner.ts` up to **line 33**, `setRun` overwrites the whole `context` JSON column on every update, so we cannot store tap claims inside `context`. Next, moving my mouse to the **Project tool window on the left sidebar of WebStorm**, I double-click `worker.ts` under `server/src` and drag its right-edge vertical scrollbar to **line 35** in the center editor pane to confirm `concurrency: 8`."

---

## 3. Stage 2 — Redis Insight (`LOOKUP`) `[Target: 04:00 → 05:30]`

- **🎯 SAY & DO:**
 > "Now, I am moving my mouse over to the **left macOS Dock** to locate the **Redis Insight** app—it is directly underneath the DataGrip icon, just above the dock divider line, with a black background and a red R logo in the middle—and I am clicking it to open Redis Insight and verify worker timing. With `bull:pingwell:[0-9]*` in the top filter bar, I click the **circular Refresh icon** above the left key list to load all 120 job hashes. In the **left key tree** under `bull` and `pingwell`, I click a `--gap 0` `Send it` hash (around `HASH 21`) and scroll down to its matching partner (around `HASH 41`): the **right-hand `Field | Value` table** shows identical payloads and `processedOn` timestamps milliseconds apart across two worker slots—confirming the race. Scrolling down the left key tree to `HASH 100` (`--gap 2000`) and clicking `HASH 120` twenty IDs later, `processedOn` is ~2,000 milliseconds after `HASH 100`'s `finishedOn`—confirming the unguarded replay. Done with Redis Insight, so I move my mouse to the **top-left Redis Insight menu** and click **Quit Redis Insight** to free memory."

---

## 4. Stage 3 — DataGrip (`LOOKUP`) `[Target: 05:30 → 07:30]`

- **🎯 Query A (state purpose BEFORE clicking Execute):**
 > "Now, I am moving my mouse over to the **left macOS Dock** to locate the **DataGrip** app—it is directly underneath the WebStorm icon and above Redis Insight, with a green, purple, and pink border and a black square showing DG in the middle—and I am clicking it to open DataGrip. Inside `console [pingwell@localhost]` in the **center editor pane**, I click **line 2** inside Query A—which counts copies of `'Here is the guide'` per `burst-` contact to verify duplicates in Postgres—and click the **green Execute button** in the top-left console toolbar. In the **bottom Services grid**, every contact shows `2` copies."
- **🎯 Query B (state purpose BEFORE clicking Execute):**
 > "Clicking **line 12** inside Query B in the `console [pingwell@localhost]` center editor—which pulls inbound taps to check whether both taps carried identical payloads—I click the **top-left green Execute button**. The **bottom Services grid** confirms both taps carry the same four-part `pw:<runId>:menu:go`."
- **🎯 Query C (state purpose BEFORE clicking Execute) + 4-key decision + Quit:**
 > "Clicking **line 19** inside Query C in the center editor—which inspects `flow_runs` to see what status runs finish in and whether claimed taps are tracked—I click the **top-left green Execute button**. In the **bottom Services grid**, every run ends at `status = 'done'` with no tap-claim tracking—proving **both** a replay and a race. For the unique key: message IDs change on every real tap; `waiting_button` breaks older buttons; bare four-part payloads break looping menus; so **run + node + button + base-36 display number** solves all three inside 64 bytes. Moving to the **top-left DataGrip menu**, I click **Quit DataGrip**."

---

## 5. Stage 4 — WebStorm (`CREATE`) `[Target: 07:30 → 19:30]`

> **Golden Rule for EVERY step below:** Say **`🎯 BEFORE TYPING`** (element + line # + center editor + **WHY**) *first*, type silently (dropping the tiny mid-typing location check-in if >45 s), then move straight on! **Do NOT read code syntax aloud!**

### Step 4.1: Import `tap` and `test-flows.json` on lines 11–12 of `server/test/engine.test.ts`

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Now, I am moving my mouse over to the **left macOS Dock** to locate the **WebStorm** app—it is directly underneath the Terminal icon and above DataGrip, with a blue and yellow border and a black square showing WS in the middle—and I am clicking it to open WebStorm and write failing tests first. In the **top editor tab bar**, I click `engine.test.ts`—the first tab on the far left, next to `schema.sql`—triple-click **line 10** in the center editor pane, copy it with Command-C, and paste onto **line 11**. I am adding two imports on **lines 11 and 12 of `engine.test.ts`**: `handleButton` aliased as `tap` so our tests can press buttons directly against Postgres, and `recording/test-flows.json` so we reuse the exact flow fixtures without duplicating JSON."

- **⌨️ EDIT / TYPE (lines 11–12 of `engine.test.ts`):**
```ts
import { handleButton as tap } from '../src/engine/runner.js';
import data from '../../recording/test-flows.json' with { type: 'json' };
```
*(If >30 s, say: "Finishing the `test-flows.json` import on line 12 of `engine.test.ts` in the center editor so all three tests share our fixtures.")*

---

### Step 4.2: Add `run`/`chk` helpers (lines 246–247) and Test 1 (lines 249–255) in `engine.test.ts`

#### Chunk A — Helpers `run` & `chk` (lines 246–247)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Dragging the **right-edge vertical scrollbar** of `engine.test.ts` down to **line 244** in the center editor pane, I click at the end of line 244 and press Enter twice to add two one-line helpers on **lines 246 and 247**: `run` starts a fixture flow through `/api/sandbox/run` and returns the contact ID, and `chk` asserts the exact count of matching bot replies so our three button tests stay concise."

- **⌨️ TYPE (lines 246–247):**
```ts
const run = async (i: number) => (await api('POST', '/api/sandbox/run', { flowId: (await createFlow('t', data.flows[i])).id })).contactId;
const chk = async (t: string, n = 1) => assert.equal((await sandboxMessages(t)).length, n);
```
*(Watch parens on `chk`: `(await sandboxMessages(t)).length`! Mid-typing check-in on line 247: "Adding the `chk` reply-count helper on line 247 of `engine.test.ts` in the center editor.")*

#### Chunk B — Test 1 (`double tap`, lines 249–255)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Pressing Enter twice to **line 249 of `engine.test.ts` in the center editor pane**, I am writing Test 1 (`double tap`). Its purpose is to reproduce both halves of the bug: firing two simultaneous button taps with `Promise.all` and then re-tapping the same button two seconds later must send `'Here is the guide'` only once."

- **⌨️ TYPE (lines 249–255 — triple-click line 252 `await chk` → `⌘C`, click line 254 → `⌘V`!):**
```ts
test('double tap', async () => {
 const c = await run(0), p = await getButton('Want the guide?');
 await Promise.all([tap(c, p), tap(c, p)]);
 await chk('Here is the guide');
 await sleep(2000); await tap(c, p);
 await chk('Here is the guide');
});
```
*(Mid-typing check-in at line 253: "Still on line 253 of `engine.test.ts` in the center editor—waiting two seconds, re-tapping, and copying line 252 to line 254 to verify the replay count stays at one.")*

---

### Step 4.3: Copy Test 1 twice for Test 2 (`older button`, lines 257–262)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Highlighting **lines 249 to 255 of `engine.test.ts` in the center editor pane**, I copy Test 1 with Command-C, click below line 255, and paste it twice with Command-V as templates for Tests 2 and 3. Clicking onto **line 257 of `engine.test.ts` in the center editor**, I am editing the first copy into Test 2 (`older button`) to prove an older button on `Menu A` still resumes its branch once even after the chat advances to `Menu B`."

- **⌨️ EDIT LINES 257–262 (tip: copy `await getButton('Menu A', 1)` onto line 259 and change `1` → `0`!):**
```ts
test('older button', async () => {
 const c = await run(1), p = await getButton('Menu A', 1);
 await tap(c, await getButton('Menu A', 0));
 await tap(c, p); await tap(c, p);
 await chk('You picked Other');
});
```
*(Watch capital **`O`** in `'You picked Other'`! Mid-typing check-in: "On line 261 of `engine.test.ts` in the center editor, checking `'You picked Other'` was sent once.")*

---

### Step 4.4: Edit second copy into Test 3 (`looping menu`, lines 264–271)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Clicking onto **line 264 of `engine.test.ts` in the center editor pane**, I am editing the second pasted copy into Test 3 (`looping menu`). Its purpose is to prove a looping menu generates a fresh payload on pass two, runs once per pass, and ignores re-tapping pass one."

- **⌨️ EDIT LINES 264–271 (tip: copy `await getButton('Another tip?')` from `p1` onto `p2`!):**
```ts
test('looping menu', async () => {
 const c = await run(2), p1 = await getButton('Another tip?');
 await tap(c, p1);
 const p2 = await getButton('Another tip?');
 assert.notEqual(p2, p1);
 await tap(c, p2); await tap(c, p1);
 await chk('Here is a tip', 2);
});
```
*(Mid-typing check-in at line 268: "On line 268 of `engine.test.ts` in the center editor, asserting pass two's payload differs from pass one and total tips stay at two.")*

---

### Step 4.5: Run `npm test` to confirm all 3 new tests fail
- **🎯 SAY & DO:**
 > "Moving my mouse down to the **`Local (2)`** tab—to the right of **`Local`** in the **Terminal pane at the bottom of WebStorm**—I press Up Arrow to recall `npm test` and press Enter in the bottom Terminal pane to prove all three new tests fail on the unfixed code."
- **While waiting:** *"Node is running all 20 original tests plus our 3 new tests against Postgres, Redis, and BullMQ."*
- **When `20 pass, 3 fail` prints:** *"In the `Local (2)` tab of the bottom Terminal pane, all 20 original tests pass and all 3 new tests (`double tap`, `older button`, `looping menu`) fail as expected. Ready to build the fix."*

---

## 6. Stage 5 — WebStorm (`MODIFY`) `[Target: 19:30 → 31:00]`

> **Order matters:** Save `schema.sql` first and restart `npm run dev -w server` immediately (`tsx watch` does not watch `.sql` files).

### Step 5.1: `server/src/db/schema.sql` (lines 106–107) + restart server

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Moving my mouse up to the **top editor tab bar**, I click `schema.sql`—between `engine.test.ts` and `runner.ts`. I am adding two idempotent columns to `flow_runs` on **lines 106 and 107 in the center editor pane**, right above the `flow_runs_waiting_idx` index so concurrent booting servers cannot deadlock in one transaction: `buttons_shown` counts how many times a run shows buttons, and `taps_claimed` stores claimed tap keys as a text array. To avoid typos, I drag the right-edge vertical scrollbar to **line 138**, triple-click the `alter table users` line, copy it with Command-C, drag back up to **line 105**, and paste onto **line 106**."

- **⌨️ EDIT LINES 106–107 (edit line 106, then triple-click line 106 → `⌘C` → paste onto line 107!):**
```sql
alter table flow_runs add column if not exists buttons_shown int not null default 0;
alter table flow_runs add column if not exists taps_claimed text[] not null default '{}';
```
*(Watch **`buttons_shown`** plural `s`, **`taps_claimed`** with `i`, **`default`**! Mid-typing check-in: "Copying line 106 of `schema.sql` in the center editor onto line 107 for the `taps_claimed` array.")*

- **🎯 SAY TO SAVE & RESTART SERVER:**
 > "Moving my mouse up to the **`File` menu between `WebStorm` and `Edit` in the top-left menu bar**, I click **Save All** so `schema.sql` is on disk. Next, moving down to the **`Local`** tab—next to the `Terminal` label in the **Terminal pane at the bottom of WebStorm**—I press Control-C to stop the dev server, press Up Arrow for `npm run dev -w server`, and press Enter in the bottom Terminal pane so the boot migration creates both columns."
- **While waiting:** *"While the server restarts in the `Local` tab of the bottom Terminal pane, `migrate()` is adding `buttons_shown` and `taps_claimed` to Postgres."*

---

### Step 5.2: `server/src/engine/runner.ts` (edit ONLY lines 12 and 18 **in place** — skip line 16!)

#### Chunk A — Line 12 (`buttonPayload`)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Moving my mouse up to the **top editor tab bar**, I click `runner.ts`—between `schema.sql` and `channels.test.ts`—drag the right-edge vertical scrollbar to the top, and click **line 12 inside `buttonPayload` in the center editor pane**. I am adding the `shown` display counter and encoding it in base 36 so over two billion button displays fit inside Telegram's 64-byte callback limit."

- **⌨️ EDIT LINE 12 IN PLACE:**
```ts
export const buttonPayload = (runId: string, nodeId: string, buttonId: string, shown: number) => `pw:${runId}:${nodeId}:${buttonId}:${shown.toString(36)}`;
```

#### Chunk B — Line 18 (`parseButtonPayload`)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Moving my mouse down to **line 18 inside `parseButtonPayload` in `runner.ts` center editor**, I am adding `tapKey` by slicing off the `pw:<runId>:` prefix so five-part payloads get a per-display key `node:button:shown` while legacy four-part payloads already in chats keep `node:button`."

- **⌨️ EDIT LINE 18 IN PLACE (skip line 16!):**
```ts
 return { runId, nodeId, buttonId, tapKey: p.slice(runId.length + 4) };
```

---

### Step 5.3: `server/src/engine/runner.ts` (`execute` → `case 'message'`, lines 133 & 137)

- **🎯 SAY BEFORE TYPING LINE 133 (Location + Purpose):**
 > "Moving my mouse to the **right-edge vertical scrollbar of `runner.ts`**, I click the **red error stripe** to jump to `case 'message'`, then click at the end of `const buttons` on **line 132 in the center editor pane** and press Enter to **line 133**. I am adding an atomic Postgres update on line 133 that increments `buttons_shown` and returns the new ticket number whenever a message has buttons, so two workers can never hand out the same display number."

- **⌨️ TYPE LINE 133 (tip: double-click `buttons_shown` → `⌘C` to paste the 2nd & 3rd spots!):**
```ts
 const shown = buttons.length && (await one('update flow_runs set buttons_shown=buttons_shown+1 where id=$1 returning buttons_shown as shown', [run.id])).shown;
```
*(If >40 s, say: "Finishing the atomic `buttons_shown` update on line 133 of `runner.ts` in the center editor.")*

- **🎯 SAY BEFORE EDITING LINE 137 (Location + Purpose — fixes the `00:42:43` Check 24 finding!):**
 > "Now I click inside the `buttonPayload` call on **line 137 of `runner.ts` in the center editor pane** to pass `shown` as the fourth argument so each button carries its unique display number and clears the TypeScript error."

- **⌨️ EDIT LINE 137:**
```ts
 buttons: buttons.map((b) => ({ label: b.label, payload: buttonPayload(run.id, node!.id, b.id, shown) })),
```

---

### Step 5.4: `server/src/engine/runner.ts` (`handleButton`, line 219 — copy line 133 down!)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Triple-clicking **line 133 of `runner.ts` in the center editor**, I copy our `update flow_runs` query shell with Command-C, drag the right-edge vertical scrollbar down to `handleButton` on **line 212**, click at the end of `graph.nodes.some` on **line 218**, press Enter, and paste onto **line 219**. I am turning **line 219 inside `handleButton` in the center editor pane** into an atomic conditional Postgres update that appends `parsed.tapKey` onto `taps_claimed` only if it is not already claimed, returning `true` immediately on duplicates so no lock is held across network sends and button labels never trigger keywords."

- **⌨️ EDIT LINE 219 (tip: double-click `taps_claimed` → `⌘C` for the 2nd & 3rd spots! NO comma after `returning id`!):**
```ts
 if (!(await one('update flow_runs set taps_claimed=taps_claimed||$2 where id=$1 and not($2=any(taps_claimed)) returning id', [run.id, parsed.tapKey]))) return true;
```
*(If >40 s, say: "Finishing the conditional `taps_claimed` claim on line 219 inside `handleButton` in `runner.ts` center editor.")*

---

### Step 5.5: `server/test/channels.test.ts` (lines 107, 110, 111)

- **🎯 SAY BEFORE TYPING (Location + Purpose):**
 > "Moving my mouse up to the **top editor tab bar**, I click `channels.test.ts`—to the right of `runner.ts`—and drag the right-edge vertical scrollbar down to **line 106 in the center editor pane**. I am updating **line 107** to pass the largest six-digit base-36 display number (`36 ** 6 - 1`, six `z`'s) so Telegram's 64-byte limit is enforced at worst case, and copying **line 109** twice onto **lines 110 and 111** to verify `tapKey` for both five-part and legacy four-part payloads."

- **⌨️ EDIT LINES 107, 110, 111 (keep `assert.deepEqual` and keep `'n_abc123'` on line 110 — just insert `:b_xyz789:zzzzzz`!):**
```ts
test('Button payloads fit Telegram’s 64-byte callback limit', () => {
 const p = buttonPayload(crypto.randomUUID(), 'n_abc123', 'b_xyz789', 36 ** 6 - 1);
 assert.ok(Buffer.byteLength(p) <= 64, `${p.length} bytes`);
 assert.deepEqual(parseButtonPayload(p)?.nodeId, 'n_abc123');
 assert.deepEqual(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');
 assert.deepEqual(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');
 assert.equal(parseButtonPayload('GET_STARTED'), null);
});
```
*(Watch `'n_abc123:b_xyz789:zzzzzz'` on line 110 — don't drop `b_xyz789`!)*

---

### Step 5.6: Run post-fix `tap-burst.ts` ×2 (`↑`) & save `recording/ROOT-CAUSE.md`

- **🎯 SAY & DO (`after-gap0.txt`):**
 > "Moving my mouse down to the **`Local (2)`** tab—to the right of **`Local`** in the **Terminal pane at the bottom of WebStorm**—I press Up Arrow to recall `before-gap0.txt`, change `before` to `after`, and press Enter in the bottom Terminal pane to verify all 20 simultaneous pairs against our fix."
- **While waiting:** *"40 simultaneous button taps are hitting our 8 workers; Postgres should let only one per pair claim the tap."*
- **When `0/20` prints — SAY & DO (`after-gap2000.txt`):**
 > "Every pair shows `1` copy and `ok` (`0/20` wrong) with a 49-byte payload ending in `:1`. Still in the **`Local (2)`** tab of the **Terminal pane at the bottom of WebStorm**, I press Up Arrow, change `0` to `2000` in both places, and press Enter in the bottom Terminal pane to verify the 2-second delayed replay."
- **While waiting (~5 s):** *"Each contact taps once, waits two seconds, and taps again—the second tap should find its key already in `taps_claimed`."*
- **When `0/20` prints — SAY & DO (`ROOT-CAUSE.md`):**
 > "Again `0/20` wrong in the bottom Terminal pane. Now moving my mouse to the **Project tool window on the left sidebar of WebStorm**, I double-click `ROOT-CAUSE.md` under `recording`, verify **lines 8 to 15 in the center editor pane** match all four logs (`20/20` before, `0/20` after), and move to the **`File` menu between `WebStorm` and `Edit` in the top-left menu bar** to click **Save All**."

---

## 7. Stage 6 — WebStorm (`LOOKUP`) `[Target: 31:00 → 35:30]`

### Step 6.1: Final `npm test`, `npm run typecheck`, and `worker.ts` check
- **🎯 SAY & DO (`npm test` — fixes `00:55:39` finding!):**
 > "Moving my mouse down to the **`Local (2)`** tab—to the right of **`Local`** in the **Terminal pane at the bottom of WebStorm**—I press Up Arrow to recall `npm test` and press Enter in the bottom Terminal pane for our final test verification."
- **While waiting:** *"Node is running all 23 tests: the 20 originals plus our 3 new tests and the updated 64-byte test."*
- **When `23 pass, 0 fail` prints — SAY & DO (`npm run typecheck`):**
 > "All 23 tests pass with 0 failures. In the **`Local (2)`** tab of the **Terminal pane at the bottom of WebStorm**, I type `npm run typecheck` and press Enter in the bottom Terminal pane to verify both TypeScript workspaces."
- **When clean — SAY & DO (`worker.ts` & `ROOT-CAUSE.md`):**
 > "`npm run typecheck` finished with zero errors. Moving my mouse up to the **top editor tab bar**, I click `worker.ts` and confirm **line 35 in the center editor pane** keeps `concurrency: 8` untouched. Finally, clicking the `ROOT-CAUSE.md` tab in the **top editor tab bar** leaves our finalized root-cause note open in the center editor pane for my closing reflection."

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

- Confirm `git diff -- server/src server/test` is clean (no leftover comments).
- Package `Deliverables.zip` as required.
- **Important:** When checking your new recording, click **`Run full AutoQC`** (NOT *Rerun failing*) so AutoQC recounts every action from scratch.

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
