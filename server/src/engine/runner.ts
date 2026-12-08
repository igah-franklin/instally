import { one, q } from '../db/index.js';
import { publish } from '../redis.js';
import { enqueue } from '../queue.js';
import { followsInstagramAccount } from '../channels/meta.js';
import { aiReply } from './ai.js';
import { deliver, getChannel, getContact, renderText } from './outbox.js';
import type { Action, ConditionData, ContactRow, FlowGraph, FlowNode, RunRow } from './types.js';

const MAX_STEPS = 60; // guards against loops in a badly wired flow

/**
 * Button payloads carry the run and node so a tap can resume exactly where it was shown,
 * plus the display number so every display of a button set has its own payload.
 */
// NARRATION: "I am in server/src/engine/runner.ts at line 12 in the WebStorm editor, updating the buttonPayload
//   function. Previously, buttonPayload only combined pw, runId, nodeId, and buttonId, so showing the same message
//   twice in a looping flow produced the exact same payload string and made two taps look identical. I am adding a
//   fourth parameter called shown of type number and appending colon followed by shown.toString(36) to the template
//   string so every display of a button set gets its own unique fifth segment. I am encoding shown in base 36 to keep
//   the payload short: with builder-style IDs the first four parts take 57 bytes and Telegram cuts callback_data at
//   64 bytes, leaving 7 bytes for the colon and up to six base-36 digits—more than two billion displays per run."
export const buttonPayload = (runId: string, nodeId: string, buttonId: string, shown: number) =>
  `pw:${runId}:${nodeId}:${buttonId}:${shown.toString(36)}`;

export function parseButtonPayload(p: string | undefined) {
  if (!p?.startsWith('pw:')) return null;
  const [, runId, nodeId, buttonId, shown] = p.split(':');
  if (!runId || !nodeId || !buttonId) return null;
  // NARRATION: "Now I am moving down inside parseButtonPayload in server/src/engine/runner.ts to split out the fifth
  //   segment called shown and build a tapKey string. Because runId already selects the exact flow_runs row, combining
  //   nodeId, buttonId, and shown inside tapKey uniquely identifies one button on one specific message display. A
  //   double tap on the same button produces the same tapKey, a button on an older message produces a different tapKey,
  //   and the same button on the next pass of a looping menu gets a new shown number. I am using a ternary so older
  //   four-part payloads already sitting in customer chats without a shown segment still parse with nodeId colon
  //   buttonId as their tapKey, letting them resume once too. Finally I am returning runId, nodeId, buttonId, and tapKey."
  const tapKey = shown ? `${nodeId}:${buttonId}:${shown}` : `${nodeId}:${buttonId}`;
  return { runId, nodeId, buttonId, tapKey };
}

async function loadGraph(flowId: string) {
  const f = await one<{ graph: FlowGraph }>('select graph from flows where id = $1', [flowId]);
  return f?.graph ?? { nodes: [], edges: [] };
}

function nextNode(graph: FlowGraph, from: string, handle: string | null = null): FlowNode | undefined {
  const edge = graph.edges.find(
    (e) => e.source === from && (handle === null ? !e.sourceHandle || e.sourceHandle === 'next' : e.sourceHandle === handle),
  );
  return edge ? graph.nodes.find((n) => n.id === edge.target) : undefined;
}

async function setRun(run: RunRow, patch: Partial<Pick<RunRow, 'node_id' | 'status' | 'context'>>) {
  Object.assign(run, patch);
  await q('update flow_runs set node_id = $2, status = $3, context = $4, updated_at = now() where id = $1', [
    run.id,
    run.node_id,
    run.status,
    run.context,
  ]);
}

async function evaluate(cond: ConditionData, contact: ContactRow) {
  switch (cond.kind) {
    case 'has_tag':
      return contact.tags.includes(cond.tag);
    case 'field_equals':
      return (contact.fields[cond.field] ?? '').toLowerCase() === (cond.value ?? '').toLowerCase();
    case 'field_exists':
      return Boolean(contact.fields[cond.field]);
    case 'channel_is': {
      const ch = await getChannel(contact.channel_id);
      return ch?.type === cond.channel;
    }
    case 'follows_account': {
      // Checked live on every pass so a "No" branch can loop back here after the contact follows.
      const ch = await getChannel(contact.channel_id);
      if (ch?.type === 'sandbox') return true; // the test chat has no account to follow
      if (ch?.type !== 'instagram') return false; // only Instagram exposes follow status
      return followsInstagramAccount(ch, contact.external_id);
    }
  }
}

async function applyActions(actions: Action[], contact: ContactRow) {
  for (const a of actions) {
    switch (a.type) {
      case 'add_tag':
        if (a.tag && !contact.tags.includes(a.tag)) contact.tags = [...contact.tags, a.tag.trim()];
        break;
      case 'remove_tag':
        contact.tags = contact.tags.filter((t) => t !== a.tag);
        break;
      case 'set_field':
        contact.fields = { ...contact.fields, [a.field]: renderText(a.value ?? '', contact) };
        break;
      case 'subscribe':
        contact.subscribed = true;
        break;
      case 'unsubscribe':
        contact.subscribed = false;
        break;
      case 'notify_human':
        contact.human_takeover = true;
        break;
    }
  }
  const [row] = await q(
    'update contacts set tags = $2, fields = $3, subscribed = $4, human_takeover = $5 where id = $1 returning *',
    [contact.id, contact.tags, contact.fields, contact.subscribed, contact.human_takeover],
  );
  await publish(contact.workspace_id, { type: 'contact', contact: row });
}

/** Messages sent by a run; the first one answers the comment that started it, if any. */
async function send(run: RunRow, contact: ContactRow, msg: Parameters<typeof deliver>[1]) {
  const commentId = run.context.commentId;
  if (commentId) await setRun(run, { context: { ...run.context, commentId: undefined } });
  await deliver(contact, msg, { sender: 'bot', commentId });
}

function validate(kind: string | undefined, value: string) {
  const v = value.trim();
  switch (kind) {
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    case 'phone':
      return /^\+?[\d\s().-]{7,20}$/.test(v);
    case 'number':
      return v !== '' && !Number.isNaN(Number(v.replace(/,/g, '')));
    default:
      return v.length > 0;
  }
}

/** Walk the graph from `node`, executing steps until the flow waits or ends. */
async function execute(run: RunRow, node: FlowNode | undefined) {
  const graph = await loadGraph(run.flow_id);
  let contact = await getContact(run.contact_id);
  if (!contact) return;

  for (let steps = 0; node && steps < MAX_STEPS; steps++) {
    // A human took over mid-flow: stop automating.
    if (contact.human_takeover) return setRun(run, { status: 'cancelled', node_id: node.id });

    switch (node.type) {
      case 'start':
        node = nextNode(graph, node.id);
        continue;

      case 'message': {
        const buttons = (node.data.buttons ?? []).filter((b) => b.label?.trim());
        // NARRATION: "I am inside the execute function's case 'message' block in server/src/engine/runner.ts, right
        //   below const buttons. Before calling send, I am declaring let shown equal to 0, and if buttons.length is
        //   non-zero I am running an atomic SQL query: update flow_runs set buttons_shown = buttons_shown + 1 where
        //   id = $1 returning buttons_shown, then storing counted.buttons_shown in shown. Using one UPDATE RETURNING
        //   increments and reads the counter in a single database step so two concurrent worker jobs on the same run
        //   can never receive the same display number, while plain messages without buttons skip the update. Right
        //   below, inside buttons.map, I am passing shown as the fourth argument to buttonPayload."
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

      case 'delay': {
        const seconds = Math.max(1, Number(node.data.seconds) || 1);
        await setRun(run, { status: 'delayed', node_id: node.id });
        await enqueue({ kind: 'resume', runId: run.id, nodeId: node.id }, { delayMs: seconds * 1000 });
        return;
      }

      case 'condition': {
        const ok = await evaluate(node.data, contact);
        node = nextNode(graph, node.id, ok ? 'true' : 'false');
        continue;
      }

      case 'action': {
        await applyActions(node.data.actions ?? [], contact);
        contact = (await getContact(run.contact_id))!;
        node = nextNode(graph, node.id);
        continue;
      }

      case 'input': {
        await send(run, contact, { text: renderText(node.data.question ?? '', contact) });
        return setRun(run, { status: 'waiting_input', node_id: node.id, context: { ...run.context, retries: 0 } });
      }

      case 'ai': {
        let reply: string;
        try {
          reply = await aiReply(contact, node.data.instructions ?? '');
        } catch (e: any) {
          console.error('AI node failed:', e.message);
          reply = '';
        }
        if (reply) {
          await send(run, contact, { text: reply });
          if (node.data.saveTo) {
            await applyActions([{ type: 'set_field', field: node.data.saveTo, value: reply }], contact);
            contact = (await getContact(run.contact_id))!;
          }
        }
        node = nextNode(graph, node.id);
        continue;
      }
    }
  }
  await setRun(run, { status: 'done', node_id: null });
}

/** Start a flow for a contact, replacing whatever flow they were waiting in. */
export async function startFlow(contactId: string, flowId: string, context: RunRow['context'] = {}) {
  const contact = await getContact(contactId);
  if (!contact) return;
  await q(
    `update flow_runs set status = 'cancelled', updated_at = now()
     where contact_id = $1 and status in ('waiting_button','waiting_input','delayed','running')`,
    [contactId],
  );
  const [run] = await q<RunRow>(
    `insert into flow_runs (workspace_id, flow_id, contact_id, status, context) values ($1,$2,$3,'running',$4) returning *`,
    [contact.workspace_id, flowId, contactId, context],
  );
  await q('update flows set runs = runs + 1 where id = $1', [flowId]);
  const graph = await loadGraph(flowId);
  const start = graph.nodes.find((n) => n.type === 'start') ?? graph.nodes[0];
  await execute(run, start);
}

/** A tapped button: continue along that button's branch (works for older messages too). */
export async function handleButton(contactId: string, payload: string): Promise<boolean> {
  const parsed = parseButtonPayload(payload);
  if (!parsed) return false;
  const run = await one<RunRow>('select * from flow_runs where id = $1 and contact_id = $2', [parsed.runId, contactId]);
  if (!run) return false;
  const graph = await loadGraph(run.flow_id);
  if (!graph.nodes.some((n) => n.id === parsed.nodeId)) return false;

  // Claim this tap before acting on it: the first copy of a tap runs the branch, every repeat is dropped.
  // NARRATION: "Now I am inside handleButton in server/src/engine/runner.ts, right below the graph.nodes.some guard
  //   and right above the comment about superseding older runs. Before the fix, handleButton never checked whether a
  //   tap had already been used, so a repeat tap two seconds later re-ran the branch as an unguarded replay, and two
  //   simultaneous taps ran together across two of the 8 BullMQ worker slots as a concurrency race. I am typing a
  //   single conditional Postgres query assigned to const claimed: update flow_runs set taps_claimed =
  //   array_append(taps_claimed, $3) where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed)) returning id,
  //   passing run.id, contactId, and parsed.tapKey. Postgres acquires a row lock during the update, so if two workers
  //   arrive at the exact same millisecond, the second worker waits, re-checks the WHERE clause against the committed
  //   row, sees parsed.tapKey already in taps_claimed, and updates zero rows. Exactly one tap wins without holding any
  //   database lock across Telegram or Meta network calls."
  const claimed = await one(
    `update flow_runs set taps_claimed = array_append(taps_claimed, $3)
     where id = $1 and contact_id = $2 and not ($3 = any(taps_claimed))
     returning id`,
    [run.id, contactId, parsed.tapKey],
  );
  // NARRATION: "Right below the claimed query in handleButton, I am typing if (!claimed) return true. When claimed is
  //   null, the tap is a duplicate and must not run the branch again. I am returning true rather than false because
  //   handleInboundMessage treats true as already handled; returning false would let the button's label text fall
  //   through into handleTextReply and keyword triggers and potentially start another flow. The incoming tap is still
  //   logged in the messages table for the inbox, while the duplicate branch execution is stopped."
  if (!claimed) return true;

  // Tapping an old button supersedes any other active run.
  await q(
    `update flow_runs set status = 'cancelled' where contact_id = $1 and id <> $2 and status in ('waiting_button','waiting_input','delayed')`,
    [contactId, run.id],
  );
  await setRun(run, { status: 'running', node_id: parsed.nodeId });
  await execute(run, nextNode(graph, parsed.nodeId, `btn:${parsed.buttonId}`));
  return true;
}

/** Free-text reply while a flow waits on an Input step. Returns false if nothing was waiting. */
export async function handleTextReply(contactId: string, text: string): Promise<boolean> {
  const run = await one<RunRow>(
    `select * from flow_runs where contact_id = $1 and status = 'waiting_input' order by updated_at desc limit 1`,
    [contactId],
  );
  if (!run?.node_id) return false;
  const graph = await loadGraph(run.flow_id);
  const node = graph.nodes.find((n) => n.id === run.node_id);
  if (!node || node.type !== 'input') return false;
  const contact = (await getContact(contactId))!;

  if (!validate(node.data.validate, text)) {
    const retries = (run.context.retries ?? 0) + 1;
    if (retries > 2) {
      await setRun(run, { status: 'done' });
      return false; // give up and let keyword triggers have a go
    }
    await setRun(run, { context: { ...run.context, retries } });
    const hint =
      node.data.retry ||
      ({ email: 'Please send a valid email address.', phone: 'Please send a valid phone number.', number: 'Please reply with a number.' } as Record<
        string,
        string
      >)[node.data.validate ?? ''] ||
      'Please try again.';
    await deliver(contact, { text: hint }, { sender: 'bot' });
    return true;
  }

  if (node.data.field) await applyActions([{ type: 'set_field', field: node.data.field, value: text.trim() }], contact);
  await setRun(run, { status: 'running' });
  await execute(run, nextNode(graph, node.id));
  return true;
}

/** Called by the queue when a Delay step finishes. */
export async function resumeAfterDelay(runId: string, nodeId: string) {
  const run = await one<RunRow>('select * from flow_runs where id = $1', [runId]);
  if (!run || run.status !== 'delayed' || run.node_id !== nodeId) return; // superseded
  const graph = await loadGraph(run.flow_id);
  await setRun(run, { status: 'running' });
  await execute(run, nextNode(graph, nodeId));
}
