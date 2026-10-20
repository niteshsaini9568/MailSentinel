const { Worker, Queue } = require("bullmq");
const { redisConnection } = require("./middlewares/redisMiddlewares");
const axios = require("axios");
const { accountClient } = require("./utils/modelProviders");
const User = require("./models/User.model");
const CustomLabel = require("./models/CustomLabel.model");
const EmailLog = require("./models/EmailLog.model");
const { getValidAccessToken } = require("./utils/tokenManager");

require("dotenv").config();

const sendMailQueue = new Queue("email-queue", { connection: redisConnection });

const { processIncomingEmail } = require('./utils/processIncomingEmail');
const { assessEmail } = require('./utils/phishTrace');
const { messageIdentity, checkpointKey } = require('./utils/messageIdentity');
const MessageCheckpoint = require('./models/MessageCheckpoint.model');
const { incomingMailQuery } = require('./utils/incomingMailQuery');
const MAX_EMAILS_PER_POLL = 3;
const POLL_INTERVAL_MS = 10000;

// ─────────────────────────────────────────────────────────────
// POLLING — checks Gmail every 10 seconds for active users
// ─────────────────────────────────────────────────────────────
const pollForNewEmails = async () => {
    try {
        const loggedInUsers = await User.find({ isLoggedIn: true, hasSnapshotted: true });
        if (loggedInUsers.length === 0) {
            process.stdout.write("⏳");
            return;
        }

        for (const user of loggedInUsers) {
            const email = user.email;
            if (!await require('./models/ModelProvider.model').exists({ email, provider: user.activeModelProvider || 'groq' })) continue;
            let token;
            try {
                token = await getValidAccessToken(email);
            } catch (err) {
                console.error(`\n⚠️ Token retrieval/refresh failed for ${email}:`, err.message);
                continue;
            }

            let messages = [];
            try {
                const res = await axios.get(
                    `https://gmail.googleapis.com/gmail/v1/users/${email}/messages`,
                    {
                        params: { q: incomingMailQuery(user), maxResults: MAX_EMAILS_PER_POLL },
                        headers: { Authorization: `Bearer ${token}` },
                    }
                );
                messages = res.data.messages || [];
            } catch (err) {
                console.error(`\n❌ Gmail fetch failed for ${email}:`,
                    err.response?.data?.error?.message || err.message);
                continue;
            }

            if (messages.length === 0) {
                process.stdout.write(".");
                continue;
            }

            console.log(`${email} — ${messages.length} unread`);
            let addedCount = 0;

            for (const msg of messages) {
                const identity = messageIdentity(email, msg.id);
                if (await redisConnection.get(checkpointKey(email, msg.id)) ||
                    await EmailLog.exists({ userEmail: email, messageId: msg.id }) ||
                    await MessageCheckpoint.exists({ _id: identity })) continue;

                const job = await sendMailQueue.add(
                    "Email to selected user",
                    { from: email, to: email, id: msg.id },
                    { jobId: identity, removeOnComplete: true, attempts: 2, backoff: { type: "exponential", delay: 5000 }, delay: addedCount * 2000 }
                );
                console.log(`✅ Job ${job.id} queued: ${msg.id}`);
                addedCount++;
            }
        }
    } catch (err) {
        console.error("\n❌ Polling error:", err.message);
    }
};

pollForNewEmails();
setInterval(pollForNewEmails, POLL_INTERVAL_MS);
console.log(`🔄 Polling every ${POLL_INTERVAL_MS / 1000}s | Max ${MAX_EMAILS_PER_POLL} emails/cycle`);


// ─────────────────────────────────────────────────────────────
// GMAIL HELPERS
// ─────────────────────────────────────────────────────────────
const getLabelId = async (email, token, labelName) => {
    try {
        const res = await axios.get(
            `https://gmail.googleapis.com/gmail/v1/users/${email}/labels`,
            { headers: { Authorization: `Bearer ${token}` } }
        );
        const found = res.data.labels.find(
            (l) => l.name.toLowerCase() === labelName.toLowerCase()
        );
        return found ? found.id : null;
    } catch (err) {
        console.error("❌ getLabelId failed:", err.message);
        return null;
    }
};

const applyGmailLabel = async (email, token, messageId, labelName) => {
    try {
        const labelId = await getLabelId(email, token, labelName);
        if (!labelId) {
            console.log(`⚠️ Gmail label "${labelName}" not found`);
            return;
        }
        await axios.post(
            `https://gmail.googleapis.com/gmail/v1/users/${email}/messages/${messageId}/modify`,
            { addLabelIds: [labelId] },
            { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
        );
        console.log(`🏷️ Label "${labelName}" applied`);
    } catch (err) {
        console.error("❌ applyGmailLabel failed:", err.message);
    }
};

const markAsRead = async (email, token, messageId) => {
    try {
        await axios.post(
            `https://gmail.googleapis.com/gmail/v1/users/${email}/messages/${messageId}/modify`,
            { removeLabelIds: ["UNREAD"] },
            { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
        );
        console.log(`📖 Marked as read`);
    } catch (err) {
        console.error("❌ markAsRead failed:", err.message);
    }
};

const buildReplyHtml = (label) => `
<div style="background:#f8f9fa;padding:28px;border-radius:12px;text-align:center;
            font-family:Arial,sans-serif;max-width:520px;margin:0 auto;
            border-left:4px solid ${label.color};">
  <h3 style="margin:0 0 10px;color:#222;">${label.name}</h3>
  <p style="color:#555;line-height:1.7;margin:0 0 16px;">${label.replyText}</p>
  <span style="background:${label.color};color:#fff;padding:4px 14px;
               border-radius:20px;font-size:13px;">${label.name}</span>
</div>`;

const sendReply = async (email, token, data, htmlContent) => {
    try {
        const raw = [
            "MIME-Version: 1.0",
            "Content-Type: text/html; charset=utf-8",
            `From: ${data.from}`,
            `To: ${data.to}`,
            `Subject: Re: ${data.subject || data.label}`,
            "",
            htmlContent,
        ].join("\r\n");
        await axios.post(
            `https://gmail.googleapis.com/gmail/v1/users/${data.from}/messages/send`,
            { raw: Buffer.from(raw).toString("base64url") },
            { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
        );
        console.log(`📧 Reply sent to: ${data.to}`);
    } catch (err) {
        console.error("❌ sendReply failed:", err.response?.data?.error?.message || err.message);
        throw err;
    }
};

const saveToDraft = async (email, token, data, htmlContent) => {
    try {
        const raw = [
            "MIME-Version: 1.0",
            "Content-Type: text/html; charset=utf-8",
            `From: ${data.from}`,
            `To: ${data.to}`,
            `Subject: Re: ${data.subject || data.label}`,
            "",
            htmlContent,
        ].join("\r\n");
        await axios.post(
            `https://gmail.googleapis.com/gmail/v1/users/${email}/drafts`,
            { message: { raw: Buffer.from(raw).toString("base64url") } },
            { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
        );
        console.log(`📝 Draft saved for: ${data.to}`);
    } catch (err) {
        console.error("❌ saveToDraft failed:", err.message);
    }
};

const classifyEmail = async (userEmail, emailContext) => {
    const customLabels = await CustomLabel.find({ userEmail: userEmail.toLowerCase() });

    const fallback = {
        id: "fallback",
        name: "More Information",
        enhancedPrompt: "Emails that don't clearly fit any category, need clarification, or are general inquiries.",
        color: "#0891b2",
        autoReply: true,
        replyText: "Thank you for your email. We will review it and get back to you shortly.",
    };

    const client = await accountClient(userEmail);
    if (customLabels.length === 0) return fallback;

    const allLabels = [...customLabels, fallback];
    const labelList = allLabels.map((l, i) => `${i + 1}. ${l.name}: ${l.enhancedPrompt}`).join("\n");

    const response = await client.chat.completions.create({
        model: client.model,
        temperature: 0.1,
        messages: [{
            role: "user",
            content: `Classify the following email into exactly ONE of these categories:\n\n${labelList}\n\nReply with ONLY the exact category name, nothing else.\n\nEmail:\n${emailContext}`,
        }],
    });

    const aiAns = response.choices[0]?.message?.content?.trim() || "";
    return allLabels.find((l) => aiAns.toLowerCase().includes(l.name.toLowerCase())) || fallback;
};

// ─────────────────────────────────────────────────────────────
// PARSE EMAIL
// ─────────────────────────────────────────────────────────────
const parseMail = async ({ from, id }) => {
    const email = from.toLowerCase();
    await accountClient(email);
    const token = await getValidAccessToken(email);
    return processIncomingEmail(email, id, {
        logs: EmailLog, checkpoints: MessageCheckpoint, redis: redisConnection,
        loadUser: account => User.findOne({ email: account }),
        fetchMessage: async (account, messageId) => (await axios.get(
            `https://gmail.googleapis.com/gmail/v1/users/${account}/messages/${encodeURIComponent(messageId)}`,
            { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 }
        )).data,
        assess: (mail, settings) => assessEmail(mail, settings, { account: email }), classify: classifyEmail,
        act: async (account, messageId, mail, label) => {
            await applyGmailLabel(account, token, messageId, label.name);
            const payload = { from: account, to: mail.from, subject: mail.subject.replace(/[\r\n]/g, ' '), label: label.name };
            if (label.autoReply) await sendReply(account, token, payload, buildReplyHtml(label));
            else await saveToDraft(account, token, payload, buildReplyHtml(label));
            await markAsRead(account, token, messageId);
        },
    });
};

const worker = new Worker(
    "email-queue",
    async (job) => {
        console.log("\n========================================");
        console.log(`🚀 Job ${job.id} | Msg: ${job.data.id}`);
        console.log("========================================");
        const result = await parseMail(job.data);
        if (result === -1) throw new Error("parseMail failed — check logs");
        return result;
    },
    { connection: redisConnection, concurrency: 1 }
);

worker.on("completed", (job) => console.log(`🎉 Job ${job.id} COMPLETED`));
worker.on("failed", (job, err) => console.error(`💥 Job ${job.id} FAILED: ${err.message}`));
worker.on("error", (err) => console.error("🔥 Worker error:", err.message));

console.log("👷 Worker ready (concurrency: 1)...");
