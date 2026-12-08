import { useEffect, useRef, useState } from 'react';
import { api, openEvents, type Message } from '../lib/api';
import { useToast } from './ui';

/** The sandbox conversation, used inside the flow builder. Nothing here reaches a real channel. */
export function TestChat({ flowId, beforeRun, onClose }: { flowId: string; beforeRun: () => Promise<void>; onClose: () => void }) {
  const toast = useToast();
  const [contactId, setContactId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [asComment, setAsComment] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const contactRef = useRef<string | null>(null);
  contactRef.current = contactId;

  const load = async () => {
    const c = await api('/api/sandbox/contact');
    if (c) {
      setContactId(c.id);
      setMessages(await api(`/api/contacts/${c.id}/messages`));
    } else {
      setContactId(null);
      setMessages([]);
    }
  };

  useEffect(() => {
    load();
    return openEvents((e) => {
      if (e.type !== 'message') return;
      if (contactRef.current && e.contactId !== contactRef.current) return;
      if (!contactRef.current) return void load();
      setMessages((m) => (m.some((x) => x.id === e.message.id) ? m : [...m, e.message]));
    });
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages]);

  const run = async () => {
    try {
      await beforeRun();
      const r = await api('/api/sandbox/run', { body: { flowId } });
      if (r.contactId !== contactId) {
        setContactId(r.contactId);
        setTimeout(load, 400);
      }
    } catch (e: any) {
      toast(e.message, true);
    }
  };

  const send = async (e?: React.FormEvent, payload?: { text: string; payload: string }) => {
    e?.preventDefault();
    const body = payload ?? (asComment ? { comment: { text, postId: 'test-post' } } : { text });
    if (!payload && !text.trim()) return;
    setText('');
    await api('/api/sandbox/send', { body });
    if (!contactId) setTimeout(load, 600);
  };

  const reset = async () => {
    await api('/api/sandbox/send', { body: { reset: true } });
    setContactId(null);
    setMessages([]);
  };

  return (
    <div className="test-chat">
      <div className="row" style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
        <strong className="grow">Test chat</strong>
        <button className="btn-sm btn-primary" onClick={run}>
          ▶ Run flow
        </button>
        <button className="btn-ghost btn-sm" onClick={reset} title="Forget this test contact (tags, fields, history)">
          Reset
        </button>
        <button className="btn-ghost icon-btn" onClick={onClose} aria-label="Close test chat">
          ✕
        </button>
      </div>
      <div className="messages" ref={scroller}>
        {messages.length === 0 && (
          <div className="muted small" style={{ margin: 'auto', textAlign: 'center' }}>
            Press Run flow, or type a message to test your triggers.
          </div>
        )}
        {messages.map((m) =>
          m.payload?.comment ? (
            <div key={m.id} className="comment-chip">
              💬 Commented: {m.text}
            </div>
          ) : (
            <div key={m.id} className={`bubble ${m.direction} ${m.sender === 'agent' ? 'agent' : ''}`}>
              {m.payload?.imageUrl && <img src={m.payload.imageUrl} alt="" />}
              {m.text}
              {m.payload?.buttons?.length ? (
                <div className="btns">
                  {m.payload.buttons.map((b) => (
                    <button key={b.payload} className="btn-sm" onClick={() => send(undefined, { text: b.label, payload: b.payload })}>
                      {b.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ),
        )}
      </div>
      <form onSubmit={send} style={{ borderTop: '1px solid var(--line)', padding: 10 }}>
        <div className="row">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={asComment ? 'Write a comment…' : 'Type a message…'} />
          <button className="btn-sm">Send</button>
        </div>
        <label className="check small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={asComment} onChange={(e) => setAsComment(e.target.checked)} /> Send as a post comment (tests comment triggers)
        </label>
      </form>
    </div>
  );
}
