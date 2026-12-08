import { useState, type CSSProperties, type ReactNode } from 'react';
import { KIND_META, type NodeKind } from './flowNodes';
import { LivePing } from './ui';

/** Screenshot with a light and a dark version; CSS shows the one matching the current theme. */
function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <figure className="guide-shot">
      <img className="only-light" src={`/guide/${name}-light.webp`} alt={alt} loading="lazy" />
      <img className="only-dark" src={`/guide/${name}-dark.webp`} alt={alt} loading="lazy" />
    </figure>
  );
}

const STEP_KINDS: { kind: NodeKind; says: string }[] = [
  { kind: 'message', says: 'Sends a message. You can add a picture and buttons people can tap.' },
  { kind: 'input', says: 'Asks a question and remembers the answer, like their email.' },
  { kind: 'condition', says: 'Picks a path, like "Have they been here before? Yes or no."' },
  { kind: 'action', says: 'Does a job quietly: adds a tag, saves info, or calls you in.' },
  { kind: 'delay', says: 'Waits a while before the next step, like a timer.' },
  { kind: 'ai', says: 'Lets AI write a friendly answer to whatever they asked.' },
];

const HOW: { title: string; body: ReactNode; shot: string; alt: string }[] = [
  {
    title: 'Make a new flow',
    body: (
      <>
        Go to <b>Flows</b> and press <b>New flow</b>. Give it a name you'll remember, like <i>"Price list"</i>. The builder opens.
      </>
    ),
    shot: 'new-flow',
    alt: 'The New flow window with a name typed in',
  },
  {
    title: 'Choose the doorbell (trigger)',
    body: (
      <>
        On the right, open <b>Triggers</b> and pick one. <b>Keyword in DM</b> is a good first one: type words like <i>price, cost</i>. When someone sends one of those
        words, your flow starts.
      </>
    ),
    shot: 'trigger',
    alt: 'The Triggers panel with the keywords price and cost',
  },
  {
    title: 'Add what the helper says (steps)',
    body: (
      <>
        Click <b>Message</b> on the left and type your reply. Add buttons if you want people to choose. Then connect the steps: drag from the little dot on the
        right of one step to the next step, like connect-the-dots.
      </>
    ),
    shot: 'canvas',
    alt: 'A flow on the canvas: Start, then a message with two buttons, each leading to its own message',
  },
  {
    title: 'Try it yourself',
    body: (
      <>
        Press <b>Test</b> at the top and chat with your flow. It's a practice chat, so nobody else sees it. Tap the buttons to check every path works.
      </>
    ),
    shot: 'test',
    alt: 'The test chat showing the flow replying with buttons',
  },
  {
    title: 'Switch it on',
    body: (
      <>
        Flip the <b>Live</b> switch at the top. When you see the green ping <LivePing live />, your helper is awake and answering real people.
      </>
    ),
    shot: 'live',
    alt: 'The builder header with the Live switch turned on and a green ping',
  },
];

/** Collapsed by default; opens into a step-by-step explainer of flows. */
export function FlowGuide({ style }: { style?: CSSProperties }) {
  const [open, setOpen] = useState(false);
  // Mount the content (and its screenshots) on first open, then keep it so closing can animate.
  const [mounted, setMounted] = useState(false);
  let i = 0;
  const stagger = () => ({ '--i': i++ }) as CSSProperties;

  return (
    <section className={`guide ${open ? 'open' : ''}`} style={style}>
      <button
        type="button"
        className="guide-toggle"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen(!open);
        }}
      >
        <span className="guide-icon" aria-hidden>
          ?
        </span>
        <span className="grow" style={{ textAlign: 'left', whiteSpace: 'normal' }}>
          <span className="guide-title">What's a flow, and how do I make one?</span>
          <span className="muted small guide-sub">A quick, simple guide with pictures · about 2 minutes</span>
        </span>
        <span className="guide-chev" aria-hidden>
          ⌄
        </span>
      </button>

      <div className="guide-panel" inert={!open}>
        <div className="guide-inner">
          {mounted && (
            <div className="guide-content">
              <div className="guide-block" style={stagger()}>
                <div className="eyebrow">The short version</div>
                <h2 className="guide-h">A flow is a little helper that chats for you.</h2>
                <p className="guide-p">
                  You teach it once: <i>"When someone says this, reply with that."</i> Then it answers every single time, even while you're asleep. Think of it like a
                  choose-your-own-adventure story that you write, and your customers get to play.
                </p>
              </div>

              <div className="guide-parts" style={stagger()}>
                <div className="guide-part">
                  <div className="guide-num">1</div>
                  <strong>The doorbell</strong>
                  <span className="muted small">
                    A <b>trigger</b> is what starts the flow, like someone sending the word "price" or commenting on your post.
                  </span>
                </div>
                <div className="guide-part">
                  <div className="guide-num">2</div>
                  <strong>The script</strong>
                  <span className="muted small">
                    <b>Steps</b> are what your helper says and does, one after another, connected by lines.
                  </span>
                </div>
                <div className="guide-part">
                  <div className="guide-num">3</div>
                  <strong>The on switch</strong>
                  <span className="muted small">
                    A flow only works when it's <b>Live</b>. Live flows show a green ping <LivePing live />.
                  </span>
                </div>
              </div>

              <div className="guide-block guide-action" style={stagger()}>
                <div>
                  <div className="eyebrow">See it in action</div>
                  <h3 style={{ margin: '10px 0 12px' }}>A cake shop's "price" flow</h3>
                  <ol className="guide-list">
                    <li>
                      A customer sends <b>PRICE</b>. That's the doorbell: the flow wakes up.
                    </li>
                    <li>The flow replies right away and gives two buttons to choose from.</li>
                    <li>
                      The customer taps <b>Large</b>, so the flow follows the "Large" line and sends that price.
                    </li>
                    <li>You didn't type a thing. 🎉</li>
                  </ol>
                </div>
                <div className="guide-story">
                  <div className="guide-bubble in">
                    <span className="who">Customer</span>PRICE 🙋
                  </div>
                  <div className="guide-arrow" aria-hidden>
                    ↓ the doorbell rings
                  </div>
                  <div className="guide-bubble out">
                    <span className="who">Your flow</span>Hi! Which size do you want?
                    <span className="guide-btns">
                      <span>Small</span>
                      <span>Large</span>
                    </span>
                  </div>
                  <div className="guide-arrow" aria-hidden>
                    ↓ they tap "Large"
                  </div>
                  <div className="guide-bubble out">
                    <span className="who">Your flow</span>Large is $25. Want me to save one for you?
                  </div>
                </div>
              </div>

              <div className="guide-block" style={stagger()}>
                <div className="eyebrow">Make your first flow in 5 steps</div>
              </div>
              <ol className="guide-steps">
                {HOW.map((h, n) => (
                  <li key={h.shot} className="guide-step" style={stagger()}>
                    <div className="guide-step-text">
                      <div className="guide-num">{n + 1}</div>
                      <h3>{h.title}</h3>
                      <p className="guide-p">{h.body}</p>
                    </div>
                    <Shot name={h.shot} alt={h.alt} />
                  </li>
                ))}
              </ol>

              <div className="guide-block" style={stagger()}>
                <div className="eyebrow">All the steps you can use</div>
                <div className="guide-kinds">
                  {STEP_KINDS.map(({ kind, says }) => (
                    <div key={kind} className="guide-kind">
                      <span className="sw" style={{ background: KIND_META[kind].color }} />
                      <div>
                        <strong>{KIND_META[kind].label}</strong>
                        <div className="muted small">{says}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="guide-block guide-tips" style={stagger()}>
                <div className="eyebrow">Good to know</div>
                <ul>
                  <li>A flow does nothing until it has a trigger <i>and</i> is switched on.</li>
                  <li>Not sure? Press Test. Practice chats never reach real customers.</li>
                  <li>
                    Want a reply for anything else people say? Add a <b>Default reply</b> trigger. It answers at most once every 6 hours per person, so nobody gets spammed.
                  </li>
                  <li>
                    If someone needs a real person, use an <b>Action</b> step with "Hand off to a human". They'll show up in your Inbox.
                  </li>
                </ul>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>
                  Got it, close the guide
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
