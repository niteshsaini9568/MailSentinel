const express = require("express");
const session = require("express-session");
require('dotenv').config();
const RedisStore = require('connect-redis').default;
const { redisConnection } = require('./middlewares/redisMiddlewares');
const { requireAccount } = require('./middlewares/auth');
const { phishTraceRouter } = require('./routes/phishTrace.routes');
const { googleRouter } = require("./routes/googleAuth.routes");
const { messageRouter } = require("./routes/message.routes");
const { mailRouter } = require("./routes/sendmail.routes");
const { labelsRouter } = require("./routes/labels.routes");
const { healthRouter } = require("./routes/health.routes");
const cors = require("cors");
const connectDB = require("./config/db");

const app = express();

// Connect to MongoDB
connectDB();

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('Set SESSION_SECRET to at least 32 random characters');
app.set('trust proxy', 1);
app.use(session({
    name: 'mailsentinel.sid',
    store: new RedisStore({ client: redisConnection, prefix: 'session:' }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.CROSS_SITE_COOKIES === 'true' ? 'none' : 'lax', maxAge: 86400000 },
}));

const cleanFrontendUrl = (process.env.FRONTEND_URL || "https://mail-sentinel.vercel.app").replace(/\/$/, "");

app.use(cors({
    origin: [
        cleanFrontendUrl,
        "https://mail-sentinel.vercel.app",
        "http://localhost:3000",
    ].filter(Boolean),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
}));

app.use(express.json({ limit: '64kb' }));

// Mounted first — googleRouter owns "/" so the health routes must win the match
app.use("/", healthRouter);

app.use("/", googleRouter);
app.use("/mail", mailRouter);
app.use("/api/mail", messageRouter);
app.use("/api/labels", labelsRouter);
app.use('/api/phishtrace', requireAccount, phishTraceRouter);
app.use('/api/model-providers', require('./routes/modelProviders.routes').modelProvidersRouter);
app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status === 413 ? 413 : 500).json({ error: err.status === 413 ? 'Request too large' : 'Request failed; please retry later' });
});

require("./bullmq.worker");

app.listen(process.env.PORT || 2002, () => {
    console.log("Server is running on PORT 2002");
});
