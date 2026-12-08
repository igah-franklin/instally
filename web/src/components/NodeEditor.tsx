import { newId, KIND_META, type NodeKind } from './flowNodes';

type Props = { kind: NodeKind; data: any; onChange: (data: any) => void; onDelete: () => void; aiConfigured: boolean };

const DELAY_UNITS = [
  { label: 'seconds', s: 1 },
  { label: 'minutes', s: 60 },
  { label: 'hours', s: 3600 },
  { label: 'days', s: 86400 },
];

function VariablesHint() {
  return (
    <div className="small faint" style={{ marginTop: 6 }}>
      Use <span className="mono">{'{{first_name}}'}</span>, <span className="mono">{'{{name}}'}</span> or any field like <span className="mono">{'{{email}}'}</span>.
    </div>
  );
}

export function NodeEditor({ kind, data, onChange, onDelete, aiConfigured }: Props) {
  const set = (patch: any) => onChange({ ...data, ...patch });

  return (
    <div>
      <div className="row" style={{ marginBottom: 16 }}>
        <span className="dot" style={{ background: KIND_META[kind].color }} />
        <h3 className="grow">{KIND_META[kind].label}</h3>
        {kind !== 'start' && (
          <button className="btn-ghost btn-sm btn-danger" onClick={onDelete}>
            Delete step
          </button>
        )}
      </div>

      {kind === 'start' && <p className="muted">Every run starts here. Add triggers in the Triggers tab to decide who enters this flow.</p>}

      {kind === 'message' && (
        <>
          <div className="field">
            <label>Message</label>
            <textarea rows={5} value={data.text ?? ''} onChange={(e) => set({ text: e.target.value })} placeholder="Hey {{first_name}}! …" />
            <VariablesHint />
          </div>
          <div className="field">
            <label>Image URL (optional)</label>
            <input value={data.imageUrl ?? ''} onChange={(e) => set({ imageUrl: e.target.value })} placeholder="https://…" />
          </div>
          <div className="field">
            <label>Buttons</label>
            {(data.buttons ?? []).map((b: any, i: number) => (
              <div className="row" key={b.id} style={{ marginBottom: 6 }}>
                <input
                  value={b.label}
                  maxLength={20}
                  onChange={(e) => set({ buttons: data.buttons.map((x: any, j: number) => (j === i ? { ...x, label: e.target.value } : x)) })}
                  placeholder={`Button ${i + 1}`}
                />
                <button className="btn-ghost icon-btn" onClick={() => set({ buttons: data.buttons.filter((_: any, j: number) => j !== i) })} aria-label="Remove button">
                  ✕
                </button>
              </div>
            ))}
            {(data.buttons ?? []).length < 10 && (
              <button className="btn-sm" onClick={() => set({ buttons: [...(data.buttons ?? []), { id: newId('b'), label: '' }] })}>
                + Add button
              </button>
            )}
            <div className="small faint" style={{ marginTop: 8 }}>
              Each button gets its own branch. Max 20 characters on Messenger and Instagram.
            </div>
          </div>
        </>
      )}

      {kind === 'input' && (
        <>
          <div className="field">
            <label>Question</label>
            <textarea rows={3} value={data.question ?? ''} onChange={(e) => set({ question: e.target.value })} placeholder="What's your email?" />
          </div>
          <div className="field">
            <label>Save the answer to field</label>
            <input value={data.field ?? ''} onChange={(e) => set({ field: e.target.value.replace(/[^\w]/g, '_').toLowerCase() })} placeholder="email" className="mono" />
          </div>
          <div className="field">
            <label>Expect</label>
            <select value={data.validate ?? 'any'} onChange={(e) => set({ validate: e.target.value })}>
              <option value="any">Any text</option>
              <option value="email">Email address</option>
              <option value="phone">Phone number</option>
              <option value="number">Number</option>
            </select>
          </div>
          <div className="field">
            <label>Message when the reply is invalid (optional)</label>
            <input value={data.retry ?? ''} onChange={(e) => set({ retry: e.target.value })} placeholder="Please send a valid email address." />
          </div>
        </>
      )}

      {kind === 'condition' && (
        <>
          <div className="field">
            <label>Check</label>
            <select value={data.kind} onChange={(e) => onChange({ kind: e.target.value })}>
              <option value="has_tag">Contact has tag</option>
              <option value="field_equals">Field equals</option>
              <option value="field_exists">Field is set</option>
              <option value="channel_is">Channel is</option>
              <option value="follows_account">Follows your account</option>
            </select>
          </div>
          {data.kind === 'follows_account' && (
            <p className="small muted">
              Checked live with Instagram each time this step runs. Messenger and Telegram always go to No; the test chat always goes to Yes.
              For a follow gate: send "Follow us to continue" with an "I've followed" button, point the button here, and wire No to a
              "Not yet — follow and tap again" message whose button points back to this step.
            </p>
          )}
          {data.kind === 'has_tag' && (
            <div className="field">
              <label>Tag</label>
              <input value={data.tag ?? ''} onChange={(e) => set({ tag: e.target.value })} />
            </div>
          )}
          {(data.kind === 'field_equals' || data.kind === 'field_exists') && (
            <div className="field">
              <label>Field</label>
              <input className="mono" value={data.field ?? ''} onChange={(e) => set({ field: e.target.value })} />
            </div>
          )}
          {data.kind === 'field_equals' && (
            <div className="field">
              <label>Value</label>
              <input value={data.value ?? ''} onChange={(e) => set({ value: e.target.value })} />
            </div>
          )}
          {data.kind === 'channel_is' && (
            <div className="field">
              <label>Channel</label>
              <select value={data.channel ?? ''} onChange={(e) => set({ channel: e.target.value })}>
                <option value="">Choose…</option>
                <option value="instagram">Instagram</option>
                <option value="messenger">Messenger</option>
                <option value="telegram">Telegram</option>
              </select>
            </div>
          )}
          <p className="small faint">Connect the Yes and No outputs to different steps.</p>
        </>
      )}

      {kind === 'action' && (
        <>
          {(data.actions ?? []).map((a: any, i: number) => {
            const upd = (patch: any) => set({ actions: data.actions.map((x: any, j: number) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <div key={i} className="card card-tight" style={{ marginBottom: 10, background: 'var(--surface-2)' }}>
                <div className="row" style={{ marginBottom: 8 }}>
                  <select value={a.type} onChange={(e) => upd({ type: e.target.value })}>
                    <option value="add_tag">Add tag</option>
                    <option value="remove_tag">Remove tag</option>
                    <option value="set_field">Set field</option>
                    <option value="subscribe">Subscribe to broadcasts</option>
                    <option value="unsubscribe">Unsubscribe</option>
                    <option value="notify_human">Hand off to a human</option>
                  </select>
                  <button className="btn-ghost icon-btn" onClick={() => set({ actions: data.actions.filter((_: any, j: number) => j !== i) })} aria-label="Remove action">
                    ✕
                  </button>
                </div>
                {(a.type === 'add_tag' || a.type === 'remove_tag') && <input value={a.tag ?? ''} onChange={(e) => upd({ tag: e.target.value })} placeholder="Tag name" />}
                {a.type === 'set_field' && (
                  <div className="row">
                    <input className="mono" value={a.field ?? ''} onChange={(e) => upd({ field: e.target.value })} placeholder="field" />
                    <input value={a.value ?? ''} onChange={(e) => upd({ value: e.target.value })} placeholder="value" />
                  </div>
                )}
                {a.type === 'notify_human' && <div className="small muted">Pauses automation and flags the chat in the Inbox.</div>}
              </div>
            );
          })}
          <button className="btn-sm" onClick={() => set({ actions: [...(data.actions ?? []), { type: 'add_tag', tag: '' }] })}>
            + Add action
          </button>
        </>
      )}

      {kind === 'delay' && (
        <DelayEditor seconds={Number(data.seconds) || 60} onChange={(seconds) => set({ seconds })} />
      )}

      {kind === 'ai' && (
        <>
          {!aiConfigured && <div className="notice" style={{ marginBottom: 14 }}>Add ANTHROPIC_API_KEY to .env to switch this step on. Until then it is skipped.</div>}
          <div className="field">
            <label>Instructions for Claude</label>
            <textarea rows={8} value={data.instructions ?? ''} onChange={(e) => set({ instructions: e.target.value })} />
            <div className="small faint" style={{ marginTop: 6 }}>
              Describe your business, prices, tone, and what to do if unsure. Claude sees the last 20 messages of the chat.
            </div>
          </div>
          <div className="field">
            <label>Also save the reply to field (optional)</label>
            <input className="mono" value={data.saveTo ?? ''} onChange={(e) => set({ saveTo: e.target.value })} />
          </div>
        </>
      )}
    </div>
  );
}

function DelayEditor({ seconds, onChange }: { seconds: number; onChange: (s: number) => void }) {
  const unit = [...DELAY_UNITS].reverse().find((u) => seconds % u.s === 0) ?? DELAY_UNITS[0];
  return (
    <div className="field">
      <label>Wait for</label>
      <div className="row">
        <input type="number" min={1} value={seconds / unit.s} onChange={(e) => onChange(Math.max(1, Number(e.target.value)) * unit.s)} className="mono" />
        <select value={unit.s} onChange={(e) => onChange((seconds / unit.s) * Number(e.target.value))}>
          {DELAY_UNITS.map((u) => (
            <option key={u.s} value={u.s}>
              {u.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
