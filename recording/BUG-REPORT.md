# Bug: tapping a button twice sends the branch twice

**Reported by:** backend lead · **Area:** flow engine (button taps) · **Severity:** high: customers get every message twice

## What happens
A contact taps a flow button (Telegram inline button, Instagram or Messenger quick reply) and, because of a slow connection or impatience, taps it again. Every message in that button's branch is sent twice. This happens with taps a couple of seconds apart, not only with lightning-fast double taps.

## Expected
One tap → one copy of the branch, however many times the same button is tapped.

## Rules the fix must keep
1. **Older buttons still work.** Tapping a button on an earlier message, after the flow has moved on, must still resume that button's branch, once.
2. **Looping menus work on every pass.** A menu that loops back to itself must respond on each new pass.
3. **Worker concurrency stays at 8.** Don't fix this by slowing every customer down.
4. Buttons already sitting in customers' chats must keep working after the deploy.
5. Telegram button payloads must stay within 64 bytes.

## Acceptance
- 20 tap pairs fired by a script each produce one copy of the branch, both at the same moment and 2 seconds apart.
- New tests cover this, fail on the current code and pass on the fix.
- A short root-cause note: race or replay, and what makes a tap unique.
