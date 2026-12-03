# MailSentinel

Gmail assistant: classifies new mail with your own AI provider key, then sends a reply or saves a draft per rule. PhishTrace flags phishing signals.

- `Backend/`: Express API; Gmail push notifications trigger processing (MongoDB only; no Redis, no cron)
- `Frontend/`: Next.js app; proxies `/auth` and `/api` to the backend

## What gets processed (and what never does)

- **Only mail that arrives after you sign in** (and after your first provider key is saved). Existing inbox mail is never read, replied to or marked. Signing out stops processing. Mail received while you were signed out is treated as history.
- **Never answered:** your own mail, no-reply/notification senders, newsletters and mailing lists (`List-Unsubscribe`, `List-Id`, `Precedence: bulk`), and other auto-responders (`Auto-Submitted`). Sent replies carry `Auto-Submitted: auto-replied`, so other bots don't answer them.
- **Uncategorised mail** (no label matches) is logged as *More Information*, with no reply and no draft.
- **New rules save drafts by default.** Auto-send is opt-in per label.
- **Cost cap:** at most `MAX_AI_EMAILS_PER_DAY` (default 50) AI-processed emails per account per 24h, and at most 3 per poll.

## Run locally

```bash
# Backend: needs a MongoDB (local mongod or an Atlas URI)
cd Backend && cp .env.example .env   # fill in Google OAuth + SESSION_SECRET
npm install && npm run dev            # http://localhost:2002, polls Gmail every 30s from startup

# Frontend
cd Frontend && cp .env.example .env.local
npm install && npm run dev            # http://localhost:3000
```

In Google Cloud Console, add `http://localhost:3000/auth/google/callback` as an authorised redirect URI.

## Tests (fully offline: no Gmail, no AI credits)

```bash
cd Backend
npm test           # unit tests
npm run test:e2e   # real app + in-memory MongoDB + fake Gmail + fake OpenAI
cd ../Frontend
npm run build && npm run test:ui
```

`test:e2e` reproduces the original incident: a month-old account with 40 unread emails signs in, adds a key and turns on auto-reply. It asserts zero model calls for history, and that only genuine new human mail is answered.

## Deploy on Vercel (two projects from this repo)

**1. Database.** Create a MongoDB Atlas cluster and allow access from anywhere (`0.0.0.0/0`), since Vercel has no fixed IPs.

**2. Backend project.** Set *Root Directory* = `Backend`. No build settings needed: Vercel detects Express from `index.js`. Environment variables:

| Variable | Value |
|---|---|
| `MONGODB_URI` | Atlas connection string |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google Cloud Console |
| `GOOGLE_REDIRECT_URI` | `https://<frontend>.vercel.app/auth/google/callback` |
| `FRONTEND_URL` | `https://<frontend>.vercel.app` |
| `SESSION_SECRET` | 32+ random characters |
| `PROVIDER_ENCRYPTION_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. **Back it up.** If you moved from Render, reuse the old value or saved API keys can't be decrypted. |
| `GMAIL_PUBSUB_TOPIC` | `projects/<gcp-project-id>/topics/gmail-push` (step 5) |
| `GMAIL_PUSH_TOKEN` | 16+ random letters/numbers |

**3. Frontend project.** Set *Root Directory* = `Frontend`, plus env `BACKEND_URL=https://<backend>.vercel.app`. Redeploy after changing it.

**4. Google Cloud Console.** Add the frontend callback URL above to the OAuth client's authorised redirect URIs.

**5. Gmail push (how new mail reaches the backend; no cron needed).** Do this in the same Google Cloud project as the OAuth client:

1. Enable the **Gmail API** and **Cloud Pub/Sub API**.
2. Pub/Sub → create the topic `gmail-push`.
3. On the topic's *Permissions*, add the principal `gmail-api-push@system.gserviceaccount.com` with the role **Pub/Sub Publisher**.
4. Create a subscription on the topic. Delivery type: **Push**. Endpoint: `https://<backend>.vercel.app/api/gmail/push?token=<GMAIL_PUSH_TOKEN>`. Acknowledgement deadline: 300 seconds.

On each sign-in the backend registers a Gmail *watch* for your inbox. Gmail then notifies the endpoint whenever mail arrives. Watches last 7 days and renew automatically on every notification and every dashboard visit. A watch only lapses after a full week with no inbox mail and no dashboard visit; opening the dashboard restarts it. Signing out stops it. Duplicate or repeated notifications are harmless, because each message is claimed once in MongoDB.

Health: `GET /health` (cheap) and `GET /health/deep` (checks MongoDB).
