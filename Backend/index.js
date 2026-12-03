require('dotenv').config();
const express = require("express");
const session = require("express-session");
const cors = require("cors");
const connectDB = require("./config/db");
const { MongoSessionStore } = require('./utils/sessionStore');
const { requireAccount } = require('./middlewares/auth');
const { phishTraceRouter } = require('./routes/phishTrace.routes');
const { googleRouter } = require("./routes/googleAuth.routes");
const { labelsRouter } = require("./routes/labels.routes");
const { healthRouter } = require("./routes/health.routes");
const { gmailPushRouter } = require("./routes/gmailPush.routes");
const { pollAccounts } = require('./utils/poller');

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('Set SESSION_SECRET to at least 32 random characters');

const app = express();
app.set('trust proxy', 1);

// Health checks answer even if the database is down; everything else waits for it.
app.use("/", healthRouter);
app.use(async (req, res, next) => {
    try { await connectDB(); next(); }
    catch { res.status(503).json({ error: 'Database unavailable; please retry shortly' }); }
});

app.use(session({
    name: 'mailsentinel.sid',
    store: new MongoSessionStore(),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.CROSS_SITE_COOKIES === 'true' ? 'none' : 'lax', maxAge: 86400000 },
}));

const cleanFrontendUrl = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
app.use(cors({
    origin: [cleanFrontendUrl, "http://localhost:3000"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
}));

app.use(express.json({ limit: '64kb' }));

app.use("/", gmailPushRouter);
app.use("/", googleRouter);
app.use("/api/labels", labelsRouter);
app.use('/api/phishtrace', requireAccount, phishTraceRouter);
app.use('/api/model-providers', require('./routes/modelProviders.routes').modelProvidersRouter);
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    console.error('Request failed:', err.message);
    res.status(err.status === 413 ? 413 : 500).json({ error: err.status === 413 ? 'Request too large' : 'Request failed; please retry later' });
});

// Vercel imports the exported app and relies on Gmail push (/api/gmail/push).
// `node index.js` starts a long-running server that also polls every signed-in account on a timer.
if (require.main === module) {
    const port = process.env.PORT || 2002;
    app.listen(port, () => console.log(`Server is running on port ${port}`));
    const interval = Number(process.env.POLL_INTERVAL_MS) || 30000;
    let running = false;
    const tick = async () => {
        if (running) return;
        running = true;
        try { await connectDB(); await pollAccounts(); }
        catch (err) { console.error('Polling error:', err.message); }
        finally { running = false; }
    };
    tick();
    setInterval(tick, interval);
    console.log(`Polling Gmail every ${interval / 1000}s`);
}

module.exports = app;
