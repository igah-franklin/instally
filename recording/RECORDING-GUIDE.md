# Recording guide: "a button tapped twice sends its branch twice"

This is your script for the session. It lists every file the fix touches, the order to open them in, the exact lines to change, what to show in DataGrip and Redis Insight, and a closing epilogue.

Every changed spot in the code carries a `// NARRATION:` (or `-- NARRATION:` in SQL) comment. That comment is what you say out loud while typing that line. Before the fix ships, remove the comments with a search for `NARRATION` (see "After recording").

---

## 0. The files

### Files the fix changes (final output 1)

| # | File | What changes | How to open it in WebStorm |
|---|------|--------------|----------------------------|
| 1 | `server/src/db/schema.sql` | Two new columns on `flow_runs`: `buttons_shown` and `taps_claimed` | ⇧⌘O → type `schema.sql` → ⌘L → line number |
| 2 | `server/src/engine/runner.ts` | Payload gets a display number, each display is counted, and each tap is claimed atomically | ⇧⌘O → `runner.ts` |
| 3 | `server/test/channels.test.ts` | The byte-limit test now proves the worst-case payload still fits in 64 bytes | ⇧⌘O → `channels.test.ts` |
| 4 | `server/test/engine.test.ts` | Three new tests: 20 simultaneous pairs plus a repeat 2 s later, older button, loop pass | ⇧⌘O → `engine.test.ts` |

Nothing else in `server/` or `web/` changes. The worker still runs at `concurrency: 8` (`server/src/worker.ts:35`).

### Recording files (in `recording/`, not part of the app)

| File | Role |
|------|------|
| `recording/tap-burst.ts` | **Input 3.** Fires N tap pairs at the BullMQ queue with a set gap and counts copies of the branch per pair. Contains no fix. |
| `recording/test-flows.json` | **Input 4.** The three test flows (burst, older button, looping menu). `tap-burst.ts --setup` installs them. |
| `recording/BUG-REPORT.md` | **Input 2 (draft).** The backend lead's bug report. Edit it into your own words. |
| `recording/ROOT-CAUSE.md` | **Final output 2 (draft).** The root-cause note. Swap in your own numbers after recording. |
| `recording/logs/reference-*.txt` | My measured runs, so you know what to expect. Your on-camera logs are **final output 3**. |
| `recording/fix.patch` | The complete fix as a patch, as a backup. |

---

## 1. Before you press record

1. **Reset the code to the bug, keeping the fix safe:**
   ```bash
   git stash push -m "duplicate-tap fix" -- server/src server/test
   ```
   After this, `runner.ts`, `schema.sql` and the two test files are back to the original code. `recording/` is untouched because it isn't tracked yet. To bring the fix back: `git stash pop`, or `git apply recording/fix.patch`.
2. Start Postgres and Redis (`docker compose up -d`, or your local ones) and make sure `.env` points at them.
3. Start the app: `npm run dev`. The worker runs in-process, and the schema migrates on boot.
4. Sign up in the dashboard once, if this database has no account yet.
5. Install the test flows: `npx tsx recording/tap-burst.ts --setup`
6. **DataGrip:** connect to the app database and open a console with the three queries in section 6.
7. **Redis Insight:** connect to the app's Redis and filter keys by `bull:pingwell:*`.
8. **WebStorm:** open the repo, and open the four files from section 0 as tabs in that order.

> If you run the test suite against a **brand-new, empty** database, the first run can fail with `duplicate key ... pg_extension_name_index`. That's an existing race between the test files on `create extension pgcrypto`, it happens on the original code too, and it isn't part of this bug. Run `npm run migrate:dev -w server` once first.

---

## 2. Phase 1: Reproduce

| Step | Where | Do | Say |
|---|---|---|---|
| 1.1 | Terminal | `npm test`. All **20** existing tests pass (auth 5, channels 7, engine 8). | "Everything is green. The suite only ever taps a button once, so it can't see this bug." |
| 1.2 | Terminal | `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/before-gap0.txt` | "20 contacts, each taps the same button twice at the same moment." |
| 1.3 | Terminal | Result: **20/20 DUPLICATE**, copies = 2 for every pair. | "Every pair got the branch twice." |
| 1.4 | DataGrip | Query A (copies per contact) | "Two outgoing copies for every contact, confirmed in the database." |
| 1.5 | Redis Insight | Open two `bull:pingwell:<id>` job hashes from the same pair and compare `processedOn`. | "Both taps were picked up within the same few milliseconds, on two of the 8 worker slots." |

## 3. Phase 2: Race or replay?

| Step | Where | Do | Say |
|---|---|---|---|
| 2.1 | Terminal | `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/before-gap2000.txt` | "If this were only a race, putting 2 seconds between the taps would make it go away." |
| 2.2 | Terminal | Result: **still 20/20 DUPLICATE**. | "It doesn't go away. The second tap arrives long after the first one finished, so this is a replay that nothing guards against. Turning concurrency down to 1 would fix nothing here." |
| 2.3 | WebStorm | Open `runner.ts`. Breakpoint at **line 217** (`if (!graph.nodes.some(...` in `handleButton`) and in `setRun` (**line 33** in the original code). Run with Debug. In the Test chat, tap a button twice. | "Second tap: the run is loaded and the node exists, and that's all the code checks. Then setRun sets it back to running, and the branch executes again." |
| 2.4 | DataGrip | Query C (run row) on that contact | "The run has already finished, or moved on to another node, and the second tap runs anyway." |

**Conclusion to say:** "It's both. A replay that nothing guards against, which the 2-second test proves, and a race under concurrency 8, which the simultaneous test shows. The fix has to stop repeats, and do it atomically so two simultaneous taps can't both get through."

## 4. Phase 3: Choose the key

| Step | Where | Do | Say |
|---|---|---|---|
| 3.1 | DataGrip | Query B. The two taps of a pair have an **identical payload**. | "Within a pair, the payload is byte-for-byte the same. The payload alone can't tell a double tap from a genuine second tap." |
| 3.2 | Explain | **Channel message id** (Telegram `callback_query.id`, Meta `mid`) | "Different for each real tap, so a double tap looks like two new taps. It only catches the platform redelivering one webhook. Ruled out." |
| 3.3 | Explain | **Run status = waiting_button** | "Breaks older buttons: once the run has moved on, an old button would be silently dropped. The older-button test rules it out." |
| 3.4 | Explain | **Bare payload** | "In a loop, every pass sends the same string, so the second pass would be blocked. The loop test rules it out." |
| 3.5 | Explain | **Per-display number + node + button, scoped to the run** | "Kept. Each time buttons are shown they get a new number. A second tap on the same button is the same key; an older message or the next loop pass is a different key." |

Here you write the three tests first and run them on the bug. All three fail. See step 5.4 for the code.

## 5. Phase 4: Implement (type in this order)

> **Order matters.** Do `schema.sql` first. `runner.ts` will use the new columns, and `npm run dev` restarts on `.ts` changes but **doesn't watch `.sql`**. After editing `schema.sql`, stop and restart `npm run dev` once, so the migration on boot adds the columns.

### 5.1 `server/src/db/schema.sql`
- **Go to:** original **line 105**, the blank space between `create table if not exists flow_runs (...)` (ends at line 105) and `create index if not exists flow_runs_waiting_idx` (line 106).
- **Type:** the `alter table flow_runs add column if not exists buttons_shown ..., add column if not exists taps_claimed ...` block and its NARRATION comment. In the finished file it's at **lines 106–116**.
- **Expected outcome:** after restarting `npm run dev`, DataGrip shows the two new columns on `flow_runs` (refresh the schema). Existing rows get `0` and `{}`.
- **Why this exact spot:** the narration explains the deadlock that happens if it's placed after the index. I actually hit that deadlock while building the fix.
- **Then:** restart `npm run dev` and move to `runner.ts`.

### 5.2 `server/src/engine/runner.ts`, top of the file
- **Go to:** original **lines 11–19** (`buttonPayload` and `parseButtonPayload`).
- **Change:** `buttonPayload` takes a fourth argument, `shown`, and appends `:${shown.toString(36)}`. `parseButtonPayload` reads the fifth part and returns `tapKey`. Finished file: **lines 11–34**.
- **Expected outcome:** WebStorm shows a red error at the `buttonPayload(...)` call inside `execute` (around line 136), because it now needs 4 arguments. Leave it. That's the next stop.
- **Then:** ⌘L → **136**.

### 5.3 `server/src/engine/runner.ts`, the message step in `execute`
- **Go to:** original **line 132** (`const buttons = ...` inside `case 'message'`).
- **Type:** the `let shown = 0; if (buttons.length) { update flow_runs set buttons_shown = buttons_shown + 1 ... returning buttons_shown }` block, and pass `shown` into `buttonPayload`. Finished file: **lines 147–163**.
- **Expected outcome:** the red error is gone. A message with buttons now sends payloads ending in `:1`, `:2`, … per run.
- **Then:** ⌘L → **217** (`handleButton`).

### 5.4 `server/src/engine/runner.ts`, `handleButton`: the actual fix
- **Go to:** original **line 217**, after `if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;` and before `// Tapping an old button supersedes any other active run.`
- **Type:** the claim: `update flow_runs set taps_claimed = array_append(taps_claimed, $3) where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed)) returning id`, then `if (!claimed) return true;`. Finished file: **lines 245–262**.
- **Expected outcome:** the first copy of a tap runs the branch. Every repeat, simultaneous or later, is saved in the inbox but doesn't run anything.
- **Then:** move to the tests.

### 5.5 `server/test/channels.test.ts`
- **Go to:** **line 106**, the test `Button payloads fit Telegram's 64-byte callback limit`.
- **Change:** call `buttonPayload(..., 36 ** 6 - 1)` and add the two `tapKey` assertions with their narration. Finished file: **lines 106–117**.
- **Expected outcome:** the worst-case payload is exactly **64 bytes**, and old 4-part payloads still parse.

### 5.6 `server/test/engine.test.ts`
- **Go to:** **line 12**: change the import to `import { enqueue, queue } from '../src/queue.js';`
- **Then:** go to the **end of the file** (original **line 226**) and add the helpers and three tests. Finished file: **lines 228–378**.
  - helpers `inbound`, `botMessages`, `settle`, `count`, `buttonsOf`: **lines 234–257**
  - test 1, 20 simultaneous pairs + a repeat 2 s later: **line 259**
  - test 2, older button: **line 295**
  - test 3, looping button: **line 340**
- **Why at the end:** the existing test at line 218 counts test-chat contacts, and these tests create extra ones.
- **Expected outcome:** on the original code (before 5.1–5.4) these three **fail**:
  - test 1: `simultaneous pair sent the branch twice: expected 1, actual 2`
  - test 2: `older button replayed: expected 1, actual 2`
  - test 3: `each pass of the loop needs its own payload` (both passes produced the identical `pw:...:menu:more`)

  After the fix, all three **pass**.

> **Suggested on-camera order** (matches your phases): write 5.6 right after Phase 3 and run it on the bug to show 3 red tests, then do 5.1 → 5.2 → 5.3 → 5.4 → 5.5, then run everything green.

## 6. DataGrip queries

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

-- C. The run row: after the fix, look at buttons_shown and taps_claimed
select r.id, r.node_id, r.status, r.buttons_shown, r.taps_claimed, r.updated_at
from flow_runs r join contacts c on c.id = r.contact_id
where c.external_id like 'burst-%'
order by r.created_at desc
limit 20;
```
(Before 5.1, query C fails on the two new columns. Remove them from the query for Phase 2.)

## 7. Redis Insight

- Filter keys by `bull:pingwell:*`. The queue is named `pingwell` (`server/src/queue.ts`).
- `bull:pingwell:completed` is a sorted set of finished job ids. The last 1000 are kept.
- Open a job hash `bull:pingwell:<id>`: `data` shows the tap (`payload`), and `processedOn`/`finishedOn` show when it ran. Two jobs from one pair with nearly identical `processedOn` show the race. In the gap-2000 run they're 2 s apart and still both send, which shows the replay.

## 8. Phase 5: Verify and hand over

| Step | Do | Expected |
|---|---|---|
| 8.1 | `npx tsx recording/tap-burst.ts --gap 0 --out recording/logs/after-gap0.txt` | **0/20** pairs wrong, every pair `copies 1  ok` |
| 8.2 | `npx tsx recording/tap-burst.ts --gap 2000 --out recording/logs/after-gap2000.txt` | **0/20** |
| 8.3 | DataGrip query C | `buttons_shown = 1`, `taps_claimed = {menu:go:1}`: one claim per run, the duplicate rejected |
| 8.4 | `npm test` | **23 pass, 0 fail** (20 existing + 3 new). Concurrency still 8. |
| 8.5 | `npm run typecheck` | clean |
| 8.6 | Edit `recording/ROOT-CAUSE.md` with your numbers. | Final output 2 |

My measured reference runs are in `recording/logs/reference-*.txt`: before 20/20 and 20/20, after 0/20 and 0/20.

---

## 9. Judgment calls and how they came out

1. **Serialize per contact, or mark each tap as used?** Mark each tap. The gap-2000 run is still 20/20 duplicates, and serializing can't fix that. Concurrency stays at 8.
2. **What makes a tap unique?** Run id (which row) + node + button + display number. The message id, run status and bare payload were each ruled out by a specific case (section 4).
   - Scope: only an **identical repeat** is blocked. Tapping a *different* button on the same message still works as it did before. That keeps the fix to this bug.
3. **Where to claim it?** A conditional `UPDATE ... RETURNING` on a dedicated `taps_claimed` column.
   - Not `flow_runs.context`: `setRun` rewrites the whole `context` each time, so a claim stored there would be lost.
   - Not Redis `SET NX`: it would live outside the run row and need a TTL policy.
   - Not `SELECT ... FOR UPDATE`: it would need a lock held while `execute` sends to Telegram or Meta.
4. **Payload format.** The display number goes in the payload, in base 36: 57 + 7 = 64 bytes at the worst case. Old 4-part payloads already in chats still work, and are claimed best-effort with the key node + button. *This depended on call 2.*

## 10. After recording

- Bring your work and mine into agreement: `git diff` against `recording/fix.patch`.
- Remove the narration comments before shipping. Search for `NARRATION` (⇧⌘F) across the four files and delete those comment blocks. The short non-narration comments (for example "Claim this tap before acting on it") are meant to stay.
- Package `Deliverables.zip` as your form describes.

---

## 11. Epilogue (closing narration)

> "To recap: a contact tapping a button twice got the branch twice, every single time. 20 out of 20 pairs at the same moment, and still 20 out of 20 with two seconds between the taps. That second number was the turning point. It showed this wasn't only a concurrency race: nothing in `handleButton` ever asked whether a tap had already been used. The 8 workers only made it worse.
>
> The hard part was deciding what makes a tap unique. The platform message id differs for every tap, so it can't catch a double tap. Guarding on 'waiting for a button' would have broken older buttons. The bare payload would have broken looping menus, because every pass sent the same string. What works is a number for each time buttons are shown, carried in the payload and still under Telegram's 64-byte limit, combined with the node and the button.
>
> The claim is a single conditional UPDATE in Postgres. Two workers can arrive at the same moment and exactly one wins, and no lock is ever held while we talk to Telegram or Meta. Worker concurrency is still 8.
>
> After the fix it's 0 out of 20 at both gaps. Three new tests fail on the old code and pass now: simultaneous pairs plus a late repeat, an older button that still resumes exactly once, and a loop that works on every pass. All 20 original tests still pass.
>
> What I deliberately left alone, for the next tasks: deduplicating webhook redeliveries by message id, the same claim-once rule for free-text answers on Ask steps, and `handleButton` not cancelling a competing run that's mid-`running`. Each of those is its own change with its own tests."
