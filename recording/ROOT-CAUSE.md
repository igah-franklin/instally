# Root cause: a button tapped twice sends its flow branch twice

**For:** backend lead · **Status:** fixed on branch `mercor-bug`, ready for review

## Symptom
When a contact tapped a flow button twice, the branch after that button ran twice. Every message in it went out twice.

## Measured (tap-burst, 20 pairs, worker concurrency 8)

| | gap 0 ms (simultaneous) | gap 2000 ms |
|---|---|---|
| Before | 20/20 pairs duplicated | 20/20 pairs duplicated |
| After  | 0/20 | 0/20 |

Logs: `recording/logs/before-gap0.txt`, `before-gap2000.txt`, `after-gap0.txt`, `after-gap2000.txt`.

## Cause: both a replay and a race
- **The replay was the main cause.** `handleButton` (`server/src/engine/runner.ts`) loaded the run named in the payload, set it back to `running` and executed the branch. It never checked whether that tap had already been acted on. A second tap 2 seconds later, after the first had finished, ran the branch again. Concurrency plays no part in that case, which is why the gap-2000 result matters.
- **The race made it worse.** With `concurrency: 8` and no per-contact ordering, two simultaneous taps run on two worker slots at once. A check done in application code would still let both through.

## Choosing the key that makes a tap unique

| Candidate | Result | Ruled out by |
|---|---|---|
| Channel message id (Telegram `callback_query.id`, Meta `mid`) | Different for every real tap, so it can't catch a double tap. It only catches webhook redelivery. | simultaneous-pair test |
| Run status `waiting_button` | Drops valid taps on older messages once the run has moved on | older-button test |
| Bare payload `pw:run:node:button` | Identical on every pass of a looping menu, so the second pass would be blocked | loop test |
| **Run + node + button + display number** | **Kept** | passes all three |

## The fix
1. `flow_runs` gets `buttons_shown int` and `taps_claimed text[]`. The idempotent `alter table` sits before the `flow_runs` index so concurrent boots can't deadlock.
2. Each time buttons are sent, `update ... set buttons_shown = buttons_shown + 1 returning` gives that display its own number. It's appended to the payload in base 36: `pw:<run>:<node>:<button>:<n>`. The worst case is exactly 64 bytes, Telegram's `callback_data` limit, and a test enforces it.
3. `handleButton` claims the tap before running anything:
   `update flow_runs set taps_claimed = array_append(taps_claimed, $key) where id = $run and contact_id = $contact and not ($key = any(taps_claimed)) returning id`.
   Postgres re-checks the WHERE after a concurrent update commits, so exactly one of two simultaneous taps wins. A repeat returns "handled" without running the branch, so the button label doesn't fall through to keyword triggers. No lock is held across a network send.
4. Old 4-part payloads already in chats still resume. They're claimed with the key `node:button`.

## Kept intact
- Older buttons still resume their branch, exactly once.
- Looping buttons work on every pass.
- Worker concurrency stays at 8. Tapping a *different* button on the same message behaves as before.

## Tests
Three new tests in `server/test/engine.test.ts`: 20 simultaneous pairs plus a repeat 2 s later, older button, loop pass. All three fail on the previous code and pass now. The byte-limit test in `channels.test.ts` now covers the largest display number. Full suite: 23/23. Typecheck clean.

## Deploy note
The schema migrates on boot. The API process must have booted with the new `schema.sql` before the new worker code handles jobs, otherwise jobs fail with `column "buttons_shown" does not exist`. Run `npm run migrate` first if the worker is deployed separately.

## Known and out of scope (follow-ups)
- **Job retries:** inbound jobs retry 3 times. If a send fails partway through a branch, the retry now finds the tap already claimed and does nothing, where before it re-sent the whole branch. That's the safer default, but a failed send isn't retried.
- **Webhook redelivery:** Meta and Telegram redeliveries aren't deduplicated by message id, because webhook jobs carry no `jobId`.
- **Ask steps:** a free-text answer on an Ask step can be processed twice, the same way.
- **Competing runs:** `handleButton` doesn't cancel a competing run whose status is `running`.
- **Tests on an empty database:** test files racing on `create extension pgcrypto` against a brand-new database is an existing issue in the test setup.
