# Recording Guide: "A Button Tapped Twice Sends Its Branch Twice"

Think of this guide like a **recipe book + movie script** for your recording session. Follow every checkbox in order and you won't miss a single tool, command, click, or line of code.

> **What is this bug in plain English?**
> Imagine pressing an elevator button twice because the doors felt slow, and the elevator shows up *twice*—or ordering a pizza, tapping "Order" twice, and getting two pizzas!
> Right now in Pingwell, when a user taps a chat button twice (either at the exact same millisecond **or** 2 seconds apart), the bot sends the reply branch **twice**. Your job on camera is to show the bug, prove *why* it happens, fix it, and prove the fix works.

---

## 1. Prerequisites & Tools You Need Ready

Before you touch the code, make sure you have all of these installed and ready on your computer:

1. **Node.js 20+** (Node 22 recommended) and **npm**
2. **Postgres 14+** and **Redis 6+**
   - Easiest way: **Docker Desktop** running, so `docker compose up -d` starts Postgres 16 and Redis 7 automatically.
   - Or: your own local Postgres and Redis servers running.
3. **Git** (to reset the code back to the buggy version before recording, and restore/check your diff after).
4. **WebStorm** (your code editor & debugger).
   - Mac shortcuts used below: `⇧⌘O` (Open File), `⌘L` (Go to Line), `⇧⌘F` (Search Across Files).
   - *(On Windows/Linux: `Ctrl+Shift+N`, `Ctrl+G`, `Ctrl+Shift+F`.)*
5. **DataGrip** (to look inside the Postgres database tables live on camera).
6. **Redis Insight** (to look inside the Redis job queue live on camera).
7. **Screen & mic recorder** (OBS, QuickTime, Loom, etc.).

---

## 2. The Files Cheat Sheet

### A. The 4 App Files You Will Edit on Camera (**Final Output 1**)

| # | File | What we change in it (in simple words) | How to open in WebStorm |
|---|---|---|---|
| 1 | `server/src/db/schema.sql` | Adds two memory boxes to the `flow_runs` table: `buttons_shown` (counts how many times buttons were shown) and `taps_claimed` (remembers which buttons were already clicked). | `⇧⌘O` → `schema.sql` → `⌘L` → `105` |
| 2 | `server/src/engine/runner.ts` | Puts a unique display number onto every button, counts each time buttons are shown, and locks in ("claims") each tap so the same button tap can never run twice. | `⇧⌘O` → `runner.ts` |
| 3 | `server/test/channels.test.ts` | Updates the size test to prove even a huge display number still fits inside Telegram's 64-byte button limit. | `⇧⌘O` → `channels.test.ts` |
| 4 | `server/test/engine.test.ts` | Adds 3 new automated tests: (1) 20 pairs of double-taps + a late tap 2s later, (2) clicking an old button from earlier in the chat, (3) clicking a looping menu button multiple times. | `⇧⌘O` → `engine.test.ts` |

Nothing else in `server/` or `web/` changes! The background worker still runs with **`concurrency: 8`** (`server/src/worker.ts` line 35)—meaning 8 workers can handle messages at once.

### B. Helper Files in `recording/` (Not Part of the Shipped App)

| File | What it is for |
|---|---|
| `recording/tap-burst.ts` | **Input 3.** A robot script that sends 20 pairs of fake double-taps straight into the BullMQ job queue and counts how many replies came out. Contains no fix. |
| `recording/test-flows.json` | **Input 4.** Three ready-made bot flows (`burst`, `older`, `loopy`). Running `tap-burst.ts --setup` installs them into your app. |
| `recording/BUG-REPORT.md` | **Input 2 (draft).** The backend lead's bug report. Rewrite this into your own words if needed. |
| `recording/ROOT-CAUSE.md` | **Final output 2 (draft).** Explanation of why the bug happened and how you fixed it. Update it with your own recorded test numbers afterward. |
| `recording/logs/reference-*.txt` | Example logs from a test run so you know what "before" and "after" should look like. Your own saved logs will be **Final output 3**. |
| `recording/fix.patch` | A backup copy of the entire fix, just in case you ever need to re-apply or compare it. |

---

## 3. Setup Checklist — Do ALL of This BEFORE You Press Record

Follow these steps in order from the repo root (`instareply-mercor-bug/`):

### Step 3.1: Install dependencies & create `.env`
1. Install Node packages (if `node_modules` isn't there yet):
   ```bash
   npm install
   ```
2. Create your `.env` file by copying the example:
   ```bash
   cp .env.example .env
   ```
3. **IMPORTANT PORT CHECK!** Look at `docker-compose.yml` vs `.env`:
   - If you use **`docker compose up -d`**, Docker runs Postgres on port **`5433`** (`5433:5432`), NOT `5432`!
   - Open `.env` and change `DATABASE_URL` to use port `5433`:
     ```env
     DATABASE_URL=postgres://pingwell:pingwell@localhost:5433/pingwell
     ```
   - *(If you use your own local Postgres on `5432`, leave `5432` as-is.)*

### Step 3.2: Start Postgres & Redis
```bash
docker compose up -d
```
Make sure both Postgres and Redis containers are healthy and running.

### Step 3.3: Initialize the database once
Run this **once** on a brand-new empty database:
```bash
npm run migrate:dev -w server
```
> **Why?** If you run `npm test` on a completely empty database without doing this first, two test files race to run `create extension pgcrypto` at the same time and the first run can fail with `duplicate key ... pg_extension_name_index`. That's an old test setup quirk, not part of our bug—running `migrate:dev` once avoids it.

### Step 3.4: Put the code back into the "Buggy" state
Right now, the repo may already have the fix in `server/src` and `server/test`. Hide the fix safely in Git's stash so you can start recording with the **broken** code:
```bash
git stash push -m "duplicate-tap fix" -- server/src server/test
```
- Now `schema.sql`, `runner.ts`, `channels.test.ts`, and `engine.test.ts` are back to the original buggy code.
- `recording/` stays untouched because it isn't tracked yet.
- *(Safety net: if anything goes wrong, you can always bring the fix back with `git stash pop` or `git apply recording/fix.patch`.)*

### Step 3.5: Start the app
```bash
npm run dev
```
- This starts the backend API + in-process BullMQ worker (port `4000`) and the frontend dashboard (port `5173`).
- *(Note for Windows PowerShell users: `npm run dev` uses `&` in `package.json`, which only works in Mac/Linux bash/zsh or Git Bash. On PowerShell, open two terminals and run `npm run dev -w server` in one and `npm run dev -w web` in the other.)*

### Step 3.6: Create an account in the dashboard (if you haven't yet)
1. Open **http://localhost:5173** in your browser.
2. Click **Sign up** and create an account + workspace (this automatically creates the **Test chat** sandbox channel that `tap-burst.ts` needs).
3. **Where is the 6-digit verification code?** Because `RESEND_API_KEY` is blank in `.env`, no real email is sent—look at the **server terminal log** and copy the 6-digit code printed there to finish verifying and logging in!

### Step 3.7: Install the 3 test flows
Run this in your terminal:
```bash
npx tsx recording/tap-burst.ts --setup
```
You should see: `Test flows installed: keywords burst, older, loopy.`

### Step 3.8: Set up your 3 desktop apps for the camera
1. **DataGrip:**
   - Connect to your Postgres database (`host: localhost`, `port: 5433` if using Docker or `5432` if local, `user: pingwell`, `password: pingwell`, `database: pingwell`).
   - Open a SQL console tab and paste the 3 queries from **Section 5** below so they are ready to click and run.
2. **Redis Insight:**
   - Connect to Redis (`localhost:6379`).
   - Filter keys by `bull:pingwell:*`.
3. **WebStorm:**
   - Open the `instareply-mercor-bug` repo.
   - Open these 4 tabs in exact order:
     1. `server/src/db/schema.sql`
     2. `server/src/engine/runner.ts`
     3. `server/test/channels.test.ts`
     4. `server/test/engine.test.ts`

---

## 4. Recording Script — Follow Along Step by Step!

> **How to read the "Say" column & `NARRATION` comments:**
> Every spot in the code you will type has a `// NARRATION:` (or `-- NARRATION:` in SQL) comment in the reference patch (`recording/fix.patch`). Those comments tell you what to explain out loud as you type. Remember to delete all `NARRATION` comments after recording before shipping!

---

### Phase 1: Show the Bug Happening ("Reproduce")

| Step | Where | What to do | What to say out loud |
|---|---|---|---|
| **1.1** | Terminal | Run `npm test` | *"First let's run the existing test suite. All 20 tests pass—5 auth, 7 channels, 8 engine. Everything looks green, because the tests only ever tap a button once, so they can't see this bug."* |
| **1.2** | Terminal | Run:<br>`npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` | *"Now I'll simulate 20 contacts where each person taps the exact same button twice at the exact same moment—0 milliseconds apart."* |
| **1.3** | Terminal | Point at the output: **20/20 DUPLICATE**, `copies = 2` for every pair. | *"Look at that: 20 out of 20 pairs got the branch twice."* |
| **1.4** | DataGrip | Highlight & run **Query A** (copies per contact). | *"Checking Postgres confirms it: two outgoing copies of `'Here is the guide'` were saved for every single contact."* |
| **1.5** | Redis Insight | Open two `bull:pingwell:<id>` job hashes from the same pair and compare `processedOn`. | *"In Redis, we can see why: both tap jobs were picked up within the same few milliseconds on two of our 8 worker slots."* |

---

### Phase 2: Is It Only a Speed Race, or Is Memory Missing? ("Race or Replay?")

| Step | Where | What to do | What to say out loud |
|---|---|---|---|
| **2.1** | Terminal | Run:<br>`npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt` | *"If this were only a speed race between two workers, putting a full 2-second gap between the two taps would make the problem disappear."* |
| **2.2** | Terminal | Point at the output: **still 20/20 DUPLICATE**. | *"It does NOT go away! The second tap arrives 2 seconds later—long after the first one finished—and it still sends a second copy. That proves this is also a replay bug that nothing checks for. Slowing workers down to concurrency 1 wouldn't fix this."* |
| **2.3** | WebStorm + Browser (**UI click!**) | 1. Open `server/src/engine/runner.ts`.<br>2. Put a debugger **breakpoint** on `if (!graph.nodes.some(...` inside `handleButton` (original **line 217**) and on `setRun` (original **line 33**).<br>3. Start the server in **Debug** mode in WebStorm.<br>4. In the browser (`http://localhost:5173`), go to **Flows**, open **Tap burst**, click **Test** (top right) to open **Test chat**, and click **▶ Run flow** (or type `burst`).<br>5. When `"Want the guide?"` appears with the **"Send it"** button, **click "Send it" twice** in the Test chat! | *"Let's watch what happens in the debugger on that second tap: `handleButton` loads the run, checks that the node exists in the graph, and that's all it checks! Then `setRun` flips the run back to `'running'` and executes the whole branch all over again."* |
| **2.4** | DataGrip | Run **Query C** (the `flow_runs` row—remember to temporarily remove `buttons_shown` and `taps_claimed` from the SELECT since those columns don't exist yet!). | *"Even when the run had already finished (`done`) or moved on to another step, the second tap walks right in and runs again."* |

**Say this wrap-up before Phase 3:**
> *"So it's both! It's a replay bug because nothing remembers a tap was already used—proved by the 2-second test—and it's a race condition under concurrency 8—proved by the 0-millisecond test. Our fix needs to stop repeats, AND do it atomically in the database so two simultaneous taps can't both slip through."*

---

### Phase 3: Pick the Right "Stamp" ("Choose the Key")

Explain out loud the 4 ideas for how to tell one button tap from another, and why 3 of them don't work:

1. **Idea 1 (Ruled out): Channel message ID** (like Telegram's `callback_query.id` or Meta's `mid`)
   - *Why it fails:* Every time a real person taps a button twice, Telegram/Meta gives the second tap a **brand-new** message ID! It only catches the platform retrying the exact same webhook, not a human double-tapping.
2. **Idea 2 (Ruled out): Only allow taps when `status = 'waiting_button'`**
   - *Why it fails:* What if a user gets Menu A, clicks "Next" to move to Menu B, and then scrolls up and taps "Other" on the old Menu A? If we blocked everything unless `status = 'waiting_button'` on Menu A, older buttons would silently break!
3. **Idea 3 (Ruled out): Bare payload (`pw:<run>:<node>:<button>`)**
   - *Why it fails:* What if a flow has a **loop** (e.g., "Send me another tip → More → back to the same menu")? Every pass around the loop sends the exact same string, so blocking the bare payload would break the button on pass #2!
4. **Idea 4 (THE WINNER): Run ID + Node + Button + Display Number**
   - *Why it works:* Every single time the bot displays a set of buttons in a run, it counts up (`1`, `2`, `3`...). We stick that number onto the button payload.
     - Tapping the **same** button on the **same** message twice → **same key** → blocked!
     - Tapping an **older** button from earlier → **different node/button key** → still works (once)!
     - Tapping the **same** button on pass #2 of a **loop** → **new display number** → works (once per pass)!

> **Suggested camera flow:** Right here (before fixing the code), jump to **Step 4.6** and add the 3 new tests to `server/test/engine.test.ts`, then run `npm test` to show **3 failing red tests** (`simultaneous pair`, `older button`, and `looping button`). Then come back and do Steps **4.1 → 4.5** to turn them all green! *(Or implement in order 4.1 → 4.6—either works, just follow the exact line order below.)*

---

### Phase 4: Type the Fix (Follow This Exact Order!)

> **CRITICAL RULE:** Do `schema.sql` **first**, and **stop & restart `npm run dev`** right after saving `schema.sql`!
> Why? `npm run dev` watches `.ts` files for changes, **not `.sql` files**. Restarting `npm run dev` runs `schema.sql` on boot so Postgres actually creates the two new columns before `runner.ts` tries to query them.

#### 4.1 Edit `server/src/db/schema.sql`
1. Open `server/src/db/schema.sql` (`⇧⌘O` → `schema.sql`) and jump to **line 105** (`⌘L` → `105`)—the blank line right after `create table if not exists flow_runs (...)` and **above** `create index if not exists flow_runs_waiting_idx`.
2. Add this SQL (and read the `-- NARRATION:` comment out loud while typing):
   ```sql
   -- Button taps: one branch per tap.
   -- NARRATION: "Two new columns on flow_runs, added idempotently because this file runs on every boot.
   --   buttons_shown counts how many times this run has displayed a set of buttons, so every display gets its own
   --   number, even when a looping flow shows the same message again. taps_claimed records every tap the run has
   --   already acted on. Taps are claimed per run, so the claim lives on the run row and no new table is needed.
   --   Placement matters: this whole file runs as one transaction, and the CREATE INDEX below takes a SHARE lock
   --   on flow_runs. If this ALTER came after it, two processes booting together would each hold SHARE and wait
   --   for the other's exclusive lock, which is a deadlock. Putting it first means the second process simply waits."
   alter table flow_runs
     add column if not exists buttons_shown int not null default 0,
     add column if not exists taps_claimed text[] not null default '{}';
   ```
   *(In the finished file, this sits at **lines 106–116**.)*
3. **Stop and restart `npm run dev`** now!
4. *(Check in DataGrip)* Refresh the `flow_runs` table schema to show the new `buttons_shown` (`0`) and `taps_claimed` (`{}`) columns.

#### 4.2 Edit `server/src/engine/runner.ts` (Part 1: Payload format at the top)
1. Open `server/src/engine/runner.ts` and go to original **lines 11–19** (`buttonPayload` and `parseButtonPayload`).
2. Update them to take a 4th argument `shown` and return `tapKey` (finished file: **lines 11–34**):
   ```ts
   /**
    * Button payloads carry the run and node so a tap can resume exactly where it was shown,
    * plus the display number so every display of a button set has its own payload.
    */
   // NARRATION: "The payload used to be run, node and button, so the same message shown twice in a loop produced the
   //   very same string, and two taps on it were indistinguishable. I'm adding a fifth part: the display number.
   //   It's written in base 36 to keep it short. Builder ids put the payload at 57 bytes, and Telegram silently cuts
   //   callback_data at 64. So there are 7 bytes left: one for the colon and up to six base-36 digits, which is
   //   over two billion displays per run before anything could be cut."
   export const buttonPayload = (runId: string, nodeId: string, buttonId: string, shown: number) =>
     `pw:${runId}:${nodeId}:${buttonId}:${shown.toString(36)}`;

   export function parseButtonPayload(p: string | undefined) {
     if (!p?.startsWith('pw:')) return null;
     const [, runId, nodeId, buttonId, shown] = p.split(':');
     if (!runId || !nodeId || !buttonId) return null;
     // NARRATION: "The tap key is everything after the run id. The run id already picks the row, so inside that row
     //   node + button + display number names exactly one button on exactly one message. A second tap on it has
     //   the same key, a button from an older message has a different one, and the same button on the next pass
     //   of a loop has a new display number. Old four-part payloads already sitting in chats have no display
     //   number. They still work, and their key is just node + button, so even they can only be acted on once."
     const tapKey = shown ? `${nodeId}:${buttonId}:${shown}` : `${nodeId}:${buttonId}`;
     return { runId, nodeId, buttonId, tapKey };
   }
   ```
3. You'll see a red squiggle lower down in `runner.ts` (around line 136) because `buttonPayload(...)` now expects 4 arguments. Leave it—that's the next stop!

#### 4.3 Edit `server/src/engine/runner.ts` (Part 2: Count displays in `execute`)
1. Jump to `⌘L` → **136** (inside `case 'message':`, right after `const buttons = ...`).
2. Add the counter update and pass `shown` into `buttonPayload` (finished file: **lines 147–163**):
   ```ts
         case 'message': {
           const buttons = (node.data.buttons ?? []).filter((b) => b.label?.trim());
           // NARRATION: "Before the buttons go out, the run counts this display. One UPDATE ... RETURNING both increments
           //   the counter and reads it back, so even two jobs on the same run can never get the same number.
           //   Messages without buttons skip this, so they don't use up a number."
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
   ```
3. The red squiggle disappears! Every message with buttons now gets `:1`, `:2`, `:3`... at the end of its payload.

#### 4.4 Edit `server/src/engine/runner.ts` (Part 3: Claim the tap in `handleButton`)
1. Jump to `handleButton` (around original **line 217**, right after `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` and **before** `// Tapping an old button supersedes any other active run.`).
2. Add the atomic Postgres claim (finished file: **lines 245–262**):
   ```ts
     // Claim this tap before acting on it: the first copy of a tap runs the branch, every repeat is dropped.
     // NARRATION: "This is the actual fix. Before, nothing here checked whether this tap had already been handled, so
     //   a second tap 2 seconds later simply ran the branch again (the replay), and two taps at the same moment
     //   both got through on two of the 8 worker slots (the race). Now the tap is claimed with one conditional
     //   UPDATE: add the tap key to taps_claimed only if it isn't already there. Postgres locks the row for the
     //   update, so when two workers arrive together the second one waits, re-checks the WHERE against the
     //   committed row, finds its key already there and updates nothing. Exactly one tap wins, with no lock held
     //   across any network send."
     const claimed = await one(
       `update flow_runs set taps_claimed = array_append(taps_claimed, $3)
        where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed))
        returning id`,
       [run.id, contactId, parsed.tapKey],
     );
     // NARRATION: "If the claim failed, this tap is a repeat. We return true, meaning 'handled', not false. False would
     //   let the button's label fall through to the input step and keyword triggers, and could start a different
     //   flow. The duplicate is still saved in the inbox; it just doesn't run the branch again."
     if (!claimed) return true;
   ```
   > **Plain-English explanation:** Think of `taps_claimed` as a guest list at a party. Postgres only lets one worker look at and write to the guest list at a time. Worker #1 writes `"menu:go:1"` on the list and gets in. Worker #2 waits a split second, looks at the list, sees `"menu:go:1"` is already written down, and quietly goes home (`return true`).

#### 4.5 Edit `server/test/channels.test.ts`
1. Open `server/test/channels.test.ts` and go to **line 106** (`test('Button payloads fit Telegram’s 64-byte callback limit', ...)`).
2. Update it to test the largest 6-digit base-36 display number (`36 ** 6 - 1` = `'zzzzzz'`) and backward-compatible 4-part payloads (finished file: **lines 106–117**):
   ```ts
   test('Button payloads fit Telegram’s 64-byte callback limit', () => {
     // NARRATION: "36^6 - 1 is the largest display number that still fits in six base-36 digits, 'zzzzzz'. With
     //   builder-style ids the payload is exactly 64 bytes, right at Telegram's limit and not one byte over, so the
     //   display number can never be silently cut off."
     const p = buttonPayload(crypto.randomUUID(), 'n_abc123', 'b_xyz789', 36 ** 6 - 1);
     assert.ok(Buffer.byteLength(p) <= 64, `${p.length} bytes`);
     assert.deepEqual(parseButtonPayload(p)?.nodeId, 'n_abc123');
     assert.equal(parseButtonPayload(p)?.tapKey, 'n_abc123:b_xyz789:zzzzzz');
     // NARRATION: "Payloads sent before this change have four parts. They must still parse, with a key of node + button."
     assert.equal(parseButtonPayload('pw:r:n:b')?.tapKey, 'n:b');
     assert.equal(parseButtonPayload('GET_STARTED'), null);
   });
   ```

#### 4.6 Edit `server/test/engine.test.ts`
1. Open `server/test/engine.test.ts` and go to **line 12**: change the import to also pull in `enqueue`:
   ```ts
   import { enqueue, queue } from '../src/queue.js';
   ```
2. Jump to the **very bottom** of the file (original **line 226**—it MUST go at the bottom because the test right above it at line 218 counts test-chat contacts, and our new tests create extra contacts!).
3. Add the helpers (`inbound`, `botMessages`, `settle`, `count`, `buttonsOf`) and the 3 new tests (finished file: **lines 228–378**—copy directly from `recording/fix.patch` lines 148–298 if typing live is too long):
   - **Test 1 (line 259):** 20 simultaneous pairs + a repeat 2 seconds later.
   - **Test 2 (line 295):** Clicking an older button after moving to Menu B still works once, and repeats are ignored.
   - **Test 3 (line 340):** A looping menu gives a new payload on pass 2 so it works on every pass, and pass 1's old button still stays blocked on repeat.
   - *(On the buggy code, all 3 fail with `expected 1, actual 2` or `each pass of the loop needs its own payload`. With the fix, all 3 pass!)*

---

### Phase 5: Prove It Works! ("Verify and Hand Over")

| Step | Where | What to do | What you should see |
|---|---|---|---|
| **5.1** | Terminal | `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt` | **0/20** pairs wrong! Every single pair shows `copies 1  ok`. |
| **5.2** | Terminal | `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt` | **0/20** pairs wrong! |
| **5.3** | DataGrip | Run **Query C** on `flow_runs` | `buttons_shown = 1`, `taps_claimed = {menu:go:1}` — one tap claimed per run, duplicate rejected! |
| **5.4** | Terminal | `npm test` | **23 pass, 0 fail** (20 old tests + 3 new tests). Concurrency is still 8. |
| **5.5** | Terminal | `npm run typecheck` | Clean (0 TypeScript errors). |
| **5.6** | Editor | Open `recording/ROOT-CAUSE.md` and `recording/BUG-REPORT.md` | Swap in your own measured numbers/words (**Final output 2**). |

*(My reference runs in `recording/logs/reference-*.txt` measured: Before = 20/20 and 20/20; After = 0/20 and 0/20.)*

---

## 5. DataGrip & Redis Insight Cheat Sheet

### DataGrip SQL Queries (Copy & Paste These!)
*(Note: Before Step 4.1 adds the new columns, Query C will fail unless you temporarily remove `r.buttons_shown, r.taps_claimed,` from it for Phase 2.)*

```sql
-- Query A: How many copies of the reply did each burst contact get? (Latest run first)
select c.external_id,
       count(*) filter (where m.text = 'Here is the guide') as copies
from contacts c
join messages m on m.contact_id = c.id and m.direction = 'out'
where c.external_id like 'burst-%'
group by c.external_id
order by c.external_id desc
limit 20;

-- Query B: Look at the two incoming taps of each pair — identical payload, milliseconds apart
select c.external_id, m.created_at, m.payload->>'payload' as payload
from messages m join contacts c on c.id = m.contact_id
where m.direction = 'in' and m.payload ? 'payload' and c.external_id like 'burst-%'
order by c.external_id desc, m.created_at
limit 40;

-- Query C: Look inside flow_runs (shows buttons_shown and taps_claimed after Step 4.1)
select r.id, r.node_id, r.status, r.buttons_shown, r.taps_claimed, r.updated_at
from flow_runs r join contacts c on c.id = r.contact_id
where c.external_id like 'burst-%'
order by r.created_at desc
limit 20;
```

### Redis Insight What to Look For
- Filter keys by `bull:pingwell:*` (the queue is named `pingwell` in `server/src/queue.ts`).
- `bull:pingwell:completed` holds the last 1,000 finished job IDs.
- Click a job hash `bull:pingwell:<id>`:
  - `data` shows the button `payload`.
  - `processedOn` and `finishedOn` show exact timestamps.
  - In the **gap 0** run, two jobs from the same pair have nearly identical `processedOn` timestamps → proves the **race**.
  - In the **gap 2000** run, they are 2 seconds apart and both still sent → proves the **replay**.

---

## 6. Why We Built It This Way (Judgment Calls)

If anyone asks *why* you chose this approach over another:

1. **Mark each tap as used instead of forcing 1 worker per contact:**
   Even with 1 worker (`concurrency: 1`), the 2-second-apart double-tap still duplicated 20/20 times. Marking each tap fixes *both* the race and the replay, while keeping `concurrency: 8`.
2. **What makes a tap unique (`run + node + button + display number`):**
   - Channel message ID, `waiting_button` status, and bare payloads each broke one of the rules (double-taps, older buttons, or looping menus).
   - *Scope:* Only an **identical repeat** of the same button on the same message is blocked. Tapping a *different* button on that same message still works just like before.
3. **Where we store the claim (`taps_claimed` column with conditional `UPDATE ... RETURNING`):**
   - **Why not inside `flow_runs.context`?** Because `setRun` overwrites the whole `context` JSON object every step, so a claim saved there could get wiped out.
   - **Why not Redis `SET NX`?** That would live outside Postgres and need an expiration (TTL) policy.
   - **Why not `SELECT ... FOR UPDATE`?** That would hold a database row lock open while waiting on slow network calls to Telegram or Meta.
4. **Payload format:**
   Adding `:shown` in base-36 keeps the worst-case payload at `57 + 7 = 64` bytes (Telegram's exact limit), and old 4-part payloads already sitting in users' chats still parse and get claimed best-effort as `node:button`.

---

## 7. After You Stop Recording (Cleanup & Shipping!)

1. **Check your work against the reference fix:**
   Compare your `git diff` against `recording/fix.patch` to make sure nothing was missed or mistyped.
2. **Delete all `NARRATION` comments before shipping!**
   - Search across all files in WebStorm (`⇧⌘F` → type `NARRATION`).
   - Delete every `// NARRATION:` and `-- NARRATION:` comment block.
   - **Keep** the short normal comments (like `// Claim this tap before acting on it...` and `-- Button taps: one branch per tap.`).
   - Re-run `npm test` and `npm run typecheck` one final time after deleting those comments so you know everything still passes!
3. **Package your deliverables:**
   Create `Deliverables.zip` following your submission form's instructions (with your clean code fix, your `ROOT-CAUSE.md`, your `recording/logs/*.txt` outputs, and your recording).

---

## 8. Closing Speech (Read Out Loud at the End of the Recording)

> *"To recap: a contact tapping a button twice got the branch twice, every single time. 20 out of 20 pairs at the same moment, and still 20 out of 20 with two seconds between the taps. That second number was the turning point. It showed this wasn't only a concurrency race: nothing in `handleButton` ever asked whether a tap had already been used. The 8 workers only made it worse.*
>
> *The hard part was deciding what makes a tap unique. The platform message id differs for every tap, so it can't catch a double tap. Guarding on 'waiting for a button' would have broken older buttons. The bare payload would have broken looping menus, because every pass sent the same string. What works is a number for each time buttons are shown, carried in the payload and still under Telegram's 64-byte limit, combined with the node and the button.*
>
> *The claim is a single conditional UPDATE in Postgres. Two workers can arrive at the same moment and exactly one wins, and no lock is ever held while we talk to Telegram or Meta. Worker concurrency is still 8.*
>
> *After the fix it's 0 out of 20 at both gaps. Three new tests fail on the old code and pass now: simultaneous pairs plus a late repeat, an older button that still resumes exactly once, and a loop that works on every pass. All 20 original tests still pass.*
>
> *What I deliberately left alone, for the next tasks: deduplicating webhook redeliveries by message id, the same claim-once rule for free-text answers on Ask steps, and `handleButton` not cancelling a competing run that's mid-`running`. Each of those is its own change with its own tests."*




