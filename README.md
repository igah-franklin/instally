# Pingwell

DM automation for **Instagram, Facebook Messenger and Telegram**: a visual flow builder, comment-to-DM replies, keyword triggers, broadcasts, and a live inbox with human takeover.

```
server/   Fastify + TypeScript API, flow engine, webhooks, BullMQ worker
web/      React dashboard (Vite) with a React Flow canvas
```

## What's in it

| Area | What it does |
|---|---|
| **Flow builder** | Drag-and-connect steps: Message (text, image, up to 10 buttons, each with its own branch), Ask (save a reply to a field, with email/phone/number validation and retry), Condition (tag, field, channel), Action (tag, set field, subscribe, hand off to a human), Delay, and AI reply (Claude). `{{first_name}}`, `{{name}}` and `{{any_field}}` work in every message. |
| **Triggers** | Keyword in DM (contains or exact, whole-word, accent-insensitive) · Comment on a post (keyword and post filters, random public replies, private reply sent to the comment, once per person per post) · New contact / Telegram `/start` · Default reply (max once per 6h per contact). |
| **Test chat** | Built into every workspace. Open a flow, press **Test**, and run it or send messages and fake comments. Nothing reaches a real channel. |
| **Inbox** | Live (server-sent events). Filters for unread and needs-human. Replying takes over the chat and pauses automation. Edit tags and fields, or push the contact into any flow. |
| **Contacts** | Search, filter by tag or channel, edit, delete, CSV export. |
| **Broadcasts** | Send text or a whole flow to a tag segment, now or scheduled, with a live audience count and delivery progress. Meta's 24-hour rule is built in (see below). |
| **Channels** | Facebook Login → pick Pages and their linked Instagram accounts. Or paste a Page token while testing. Telegram: paste a BotFather token and the webhook is set for you. |

## Run it locally

Needs Node 20+ (22 recommended), Postgres 14+ and Redis 6+.

```bash
docker compose up -d          # Postgres + Redis (or use your own)
npm install
cp .env.example .env          # fill in later; works without keys
npm run migrate:dev -w server
npm run dev                   # API on :4000, dashboard on :5173
```

Open http://localhost:5173, create a workspace, open **Flows → New flow** and press **Test**. Everything except the real channels works with no API keys.

`CHANNEL_DRY_RUN=true` logs outgoing Telegram/Meta messages to the server console instead of sending them. This is handy for testing webhooks with fake payloads.

## `.env` reference

| Key | Needed for | Notes |
|---|---|---|
| `PUBLIC_URL` | Telegram, Meta | Public **https** URL of the server. For local testing use a tunnel (e.g. `cloudflared tunnel --url http://localhost:4000`). |
| `WEB_URL` | Meta login | Where the dashboard runs; same as `PUBLIC_URL` in production. |
| `JWT_SECRET` | Always | `openssl rand -hex 32`. The server refuses to start in production without it. |
| `DATABASE_URL`, `REDIS_URL` | Always | |
| `META_APP_ID`, `META_APP_SECRET` | Instagram, Messenger | From your Meta app → App settings → Basic. The secret also verifies webhook signatures. |
| `META_VERIFY_TOKEN` | Instagram, Messenger | Any string; paste the same value into Meta's webhook settings. |
| `META_GRAPH_VERSION` | Instagram, Messenger | Defaults to `v23.0`; set it to the current version shown in your app dashboard. |
| `ANTHROPIC_API_KEY` | AI reply step | Optional. Without it, AI steps are skipped. `ANTHROPIC_MODEL` picks the model. |
| `RUN_WORKER_IN_PROCESS` | Scaling | `true` runs the queue worker inside the API. Set `false` and run `npm run worker` separately for more throughput. |

## Connecting Telegram (5 minutes)

1. In Telegram, message **@BotFather** → `/newbot` → copy the token.
2. Dashboard → **Channels** → paste it → **Connect**. Pingwell verifies the token and registers its webhook (needs an https `PUBLIC_URL`).
3. Make a flow with a **New contact** trigger, switch it on, and send `/start` to your bot.

## Connecting Instagram & Messenger

**1. Create the Meta app** at developers.facebook.com → *Create app* → type **Business**. Add the **Messenger** and **Instagram** products. Your Instagram account must be **Professional** (Business or Creator) and linked to a Facebook Page.

**2. Facebook Login for Business** → Settings → add the redirect URI shown on Pingwell's Channels page (`PUBLIC_URL/api/meta/callback`).

**3. Webhooks**, for both the *Page* object and the *Instagram* object:
- Callback URL: `PUBLIC_URL/webhooks/meta`
- Verify token: your `META_VERIFY_TOKEN`
- Page fields: `messages`, `messaging_postbacks`, `feed`
- Instagram fields: `messages`, `comments`

**4. Test before App Review.** While the app is in Development mode it only works for people with a role on the app (admin/developer/tester). Add yourself, connect your Page from the Channels page, and message or comment from a test account.

**5. App Review.** To serve the public you need **Advanced Access** for:

| Permission | Why Pingwell needs it |
|---|---|
| `pages_messaging` | Send Messenger replies |
| `pages_manage_metadata` | Subscribe your Page to webhooks |
| `pages_read_engagement`, `pages_show_list` | List Pages and read post comments |
| `pages_manage_engagement` | Post public replies under comments |
| `instagram_basic`, `instagram_manage_messages` | Read and send Instagram DMs |
| `instagram_manage_comments` | Read comments and send private replies |
| `business_management` | Pages owned through Business Manager |
| Human Agent feature | Lets inbox replies go out 24h–7 days after the person's last message (request it in App Review too) |

Meta asks for a screencast of each permission in use. Record the comment → DM flow and the inbox reply. Business verification is also required.

### Platform rules Pingwell already follows

- **24-hour window:** on Meta, free-form messages are only allowed within 24h of the person's last message. Broadcasts default to *people active in the last 24h*. To reach older contacts you must pick a message tag (event, purchase or account update) and use it only for that purpose. Agent replies after 24h are sent with the `HUMAN_AGENT` tag (allowed up to 7 days).
- **Comment private replies:** Meta allows one private reply per comment, sent within 7 days. The rest of the flow continues once the person replies to that DM.
- **Button labels:** Instagram/Messenger quick replies are cut to 20 characters; Telegram allows more.

## Deploy

One image runs the API, the worker and the dashboard:

```bash
docker build -t pingwell .
docker run -p 4000:4000 --env-file .env pingwell
```

Or without Docker: `npm run build && npm start` (the server serves `web/dist`). The schema migrates automatically on boot. Any Node host with Postgres + Redis works (Railway, Render, Fly.io, a VPS). Put it behind HTTPS, since Meta and Telegram require it.

## Tests

```bash
npm test
```

15 tests run against real Postgres + Redis. They cover end-to-end conversations through the engine (buttons, validation, conditions, delays via the queue, comment de-duplication, human takeover, broadcasts) and webhook parsing for every Meta and Telegram payload shape.

## How it works

```
Meta / Telegram ──webhook──▶ Fastify (verifies signature/secret, replies 200 fast)
                                  │ enqueue
                                  ▼
                         BullMQ worker ──▶ inbound handler
                                  │          ├─ waiting button/Ask step? resume it
                                  │          └─ else match triggers → start flow
                                  ▼
                         flow runner ──▶ channel adapter ──▶ Graph API / Bot API
                                  │
                       Postgres (contacts, messages, flows, runs)
                       Redis pub/sub ──▶ SSE ──▶ live inbox
```

Delays are delayed queue jobs, so they survive restarts. Button payloads carry the run and step, so tapping an old button still works.
