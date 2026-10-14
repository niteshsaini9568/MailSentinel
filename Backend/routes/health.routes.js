const express = require("express");
const mongoose = require("mongoose");
const { redisConnection } = require("../middlewares/redisMiddlewares");

const healthRouter = express.Router();

const startedAt = Date.now();

// Mongoose connection states, mapped to readable names
const MONGO_STATES = ["disconnected", "connected", "connecting", "disconnecting"];

// Ceiling on how long a single dependency probe may take in /health/deep
const CHECK_TIMEOUT_MS = 3000;

const describeState = () => ({
    mongo: MONGO_STATES[mongoose.connection.readyState] || "unknown",
    // ioredis reports "connect" | "ready" | "reconnecting" | "close" | "end"
    redis: redisConnection.status || "unknown",
});

// Redis is created with `maxRetriesPerRequest: null`, so a command issued while
// the server is unreachable queues forever instead of failing. Every deep check
// is therefore raced against a timer so the endpoint always answers.
const withTimeout = (promise, ms, label) => {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} check timed out after ${ms}ms`)), ms);
        if (timer.unref) timer.unref();
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

// Keep-alive ping — the endpoint a cron job hits so Render does not idle the
// service. Deliberately cheap: no network calls, no DB queries, just in-memory
// state, so hitting it every few minutes costs nothing. Always answers 200 as
// long as the process is alive, so a flaky Mongo or Redis does not make the
// cron look like a failure. Use /health/deep when you want dependencies
// actually verified.
healthRouter.get("/health", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.status(200).json({
        status: "ok",
        uptime: Math.floor((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
        services: describeState(),
    });
});

// Deep check — actually round-trips Mongo and Redis and answers 503 if either
// is down. Meant for dashboards and debugging, not for the keep-alive cron.
healthRouter.get("/health/deep", async (req, res) => {
    res.set("Cache-Control", "no-store");

    const checks = {};

    try {
        if (mongoose.connection.readyState !== 1) {
            throw new Error(`connection is ${MONGO_STATES[mongoose.connection.readyState] || "unknown"}`);
        }
        await withTimeout(mongoose.connection.db.admin().ping(), CHECK_TIMEOUT_MS, "Mongo");
        checks.mongo = { ok: true };
    } catch (err) {
        checks.mongo = { ok: false, error: err.message };
    }

    try {
        const pong = await withTimeout(redisConnection.ping(), CHECK_TIMEOUT_MS, "Redis");
        checks.redis = { ok: pong === "PONG" };
    } catch (err) {
        checks.redis = { ok: false, error: err.message };
    }

    const healthy = Object.values(checks).every((c) => c.ok);

    res.status(healthy ? 200 : 503).json({
        status: healthy ? "ok" : "degraded",
        uptime: Math.floor((Date.now() - startedAt) / 1000),
        timestamp: new Date().toISOString(),
        checks,
    });
});

module.exports = { healthRouter };
