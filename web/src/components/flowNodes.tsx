import { Handle, Position, type NodeProps } from '@xyflow/react';

export type NodeKind = 'start' | 'message' | 'delay' | 'condition' | 'action' | 'input' | 'ai';

export const KIND_META: Record<NodeKind, { label: string; color: string; hint: string }> = {
  start: { label: 'Start', color: 'var(--primary)', hint: 'Where every run begins' },
  message: { label: 'Message', color: 'var(--text)', hint: 'Text, image and buttons' },
  input: { label: 'Ask', color: 'var(--info)', hint: 'Collect a reply into a field' },
  condition: { label: 'Condition', color: 'var(--condition)', hint: 'Branch on tags or fields' },
  action: { label: 'Action', color: 'var(--ok)', hint: 'Tag, set field, hand off' },
  delay: { label: 'Delay', color: 'var(--muted)', hint: 'Wait before continuing' },
  ai: { label: 'AI reply', color: 'var(--primary-hi)', hint: 'Let Claude answer' },
};

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

export function defaultData(kind: NodeKind): any {
  switch (kind) {
    case 'message':
      return { text: '', buttons: [] };
    case 'delay':
      return { seconds: 60 };
    case 'condition':
      return { kind: 'has_tag', tag: '' };
    case 'action':
      return { actions: [{ type: 'add_tag', tag: '' }] };
    case 'input':
      return { question: '', field: '', validate: 'any' };
    case 'ai':
      return { instructions: 'You are a friendly assistant for our business. Answer questions briefly.' };
    default:
      return {};
  }
}

function formatDelay(s: number) {
  if (s % 86400 === 0) return `${s / 86400} day${s === 86400 ? '' : 's'}`;
  if (s % 3600 === 0) return `${s / 3600} hour${s === 3600 ? '' : 's'}`;
  if (s % 60 === 0) return `${s / 60} minute${s === 60 ? '' : 's'}`;
  return `${s} seconds`;
}

const ACTION_LABEL: Record<string, (a: any) => string> = {
  add_tag: (a) => `Add tag "${a.tag || '…'}"`,
  remove_tag: (a) => `Remove tag "${a.tag || '…'}"`,
  set_field: (a) => `Set ${a.field || '…'} = ${a.value || '…'}`,
  subscribe: () => 'Subscribe to broadcasts',
  unsubscribe: () => 'Unsubscribe',
  notify_human: () => 'Hand off to a human',
};

function conditionText(d: any) {
  switch (d.kind) {
    case 'has_tag':
      return `Has tag "${d.tag || '…'}"`;
    case 'field_equals':
      return `${d.field || '…'} is "${d.value || '…'}"`;
    case 'field_exists':
      return `${d.field || '…'} is set`;
    case 'channel_is':
      return `Channel is ${d.channel || '…'}`;
    case 'follows_account':
      return 'Follows your Instagram account';
  }
  return '';
}

function Out({ id, label, className = '' }: { id: string; label: string; className?: string }) {
  return (
    <div className={`node-out ${className}`}>
      {label}
      <Handle type="source" position={Position.Right} id={id} />
    </div>
  );
}

function Body({ text, placeholder }: { text?: string; placeholder: string }) {
  return <div className={`node-body ${text ? '' : 'placeholder'}`}>{text ? (text.length > 160 ? text.slice(0, 160) + '…' : text) : placeholder}</div>;
}

export function FlowNodeCard({ type, data, selected }: NodeProps) {
  const kind = type as NodeKind;
  const meta = KIND_META[kind];
  const d = data as any;

  return (
    <div className={`node ${kind === 'start' ? 'start' : ''} ${selected ? 'selected' : ''}`}>
      {kind !== 'start' && <Handle type="target" position={Position.Left} />}
      <div className="node-head">
        <span className="dot" style={{ background: meta.color }} />
        {meta.label}
      </div>

      {kind === 'start' && (
        <>
          <div className="node-body muted">Triggers send contacts here</div>
          <Out id="next" label="Begin" />
        </>
      )}

      {kind === 'message' && (
        <>
          {d.imageUrl && <div className="node-body faint small">🖼 Image attached</div>}
          <Body text={d.text} placeholder="Write a message…" />
          {(d.buttons ?? []).length > 0 ? (
            d.buttons.map((b: any) => <Out key={b.id} id={`btn:${b.id}`} label={b.label || 'Button'} className="btn-out" />)
          ) : (
            <Out id="next" label="Then" />
          )}
        </>
      )}

      {kind === 'input' && (
        <>
          <Body text={d.question} placeholder="Ask a question…" />
          <div className="node-body small muted" style={{ paddingTop: 0 }}>
            Saves to <span className="mono" style={{ color: 'var(--info)' }}>{d.field || '…'}</span>
            {d.validate && d.validate !== 'any' ? ` · must be ${d.validate}` : ''}
          </div>
          <Out id="next" label="After reply" />
        </>
      )}

      {kind === 'condition' && (
        <>
          <div className="node-body">{conditionText(d)}</div>
          <Out id="true" label="Yes" />
          <Out id="false" label="No" />
        </>
      )}

      {kind === 'action' && (
        <>
          <div className="node-body">
            {(d.actions ?? []).length ? (d.actions as any[]).map((a, i) => <div key={i}>{ACTION_LABEL[a.type]?.(a) ?? a.type}</div>) : <span className="faint">No actions</span>}
          </div>
          <Out id="next" label="Then" />
        </>
      )}

      {kind === 'delay' && (
        <>
          <div className="node-body">Wait {formatDelay(Number(d.seconds) || 0)}</div>
          <Out id="next" label="Then" />
        </>
      )}

      {kind === 'ai' && (
        <>
          <Body text={d.instructions} placeholder="Instructions for Claude…" />
          <Out id="next" label="Then" />
        </>
      )}
    </div>
  );
}

export const nodeTypes = Object.fromEntries((Object.keys(KIND_META) as NodeKind[]).map((k) => [k, FlowNodeCard]));
