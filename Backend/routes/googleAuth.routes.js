const express = require("express");
const nodemailer = require("nodemailer");
const axios = require("axios");
const { accountClient } = require("../utils/modelProviders");
const { redisConnection } = require("../middlewares/redisMiddlewares");
const User = require("../models/User.model");
const { getValidAccessToken, createOAuthClient } = require("../utils/tokenManager");
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { requireAccount } = require('../middlewares/auth');
const { checkpointKey, messageIdentity } = require('../utils/messageIdentity');
const MessageCheckpoint = require('../models/MessageCheckpoint.model');

require("dotenv").config();

const googleRouter = express.Router();

// Generate authorization URL with offline access and explicit consent prompt to fetch refresh token
googleRouter.get("/auth/google", (req, res) => {
    req.session.oauthState = randomBytes(32).toString('hex');
    req.session.oauthStartedAt = Date.now();
    const authUrl = createOAuthClient().generateAuthUrl({
        state: req.session.oauthState,
        access_type: "offline",
        prompt: "consent",
        scope: [
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/userinfo.profile",
            "https://www.googleapis.com/auth/gmail.modify",
            "https://www.googleapis.com/auth/gmail.readonly",
            "https://www.googleapis.com/auth/gmail.compose"
        ]
    });
    req.session.save(err => err ? res.status(500).send('Could not start sign-in') : res.redirect(authUrl));
});

// Take a snapshot of unread emails at first login and cache them to avoid processing old inbox history
const saveExistingEmailsAsCheckpoint = async (email, token) => {
    try {
        console.log(`📸 Taking inbox snapshot for ${email}...`);
        let allMessageIds = [];
        let pageToken = null;
        do {
            const params = { q: "is:unread in:inbox", maxResults: 500 };
            if (pageToken) params.pageToken = pageToken;
            const response = await axios.get(
                `https://gmail.googleapis.com/gmail/v1/users/${email}/messages`,
                { params, headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` } }
            );
            const messages = response.data.messages || [];
            allMessageIds.push(...messages.map(m => m.id));
            pageToken = response.data.nextPageToken || null;
        } while (pageToken);

        if (allMessageIds.length === 0) {
            console.log(`✅ Inbox clean for ${email}`);
            return;
        }

        const pipeline = redisConnection.pipeline();
        for (const id of allMessageIds) {
            await MessageCheckpoint.updateOne({ _id: messageIdentity(email, id) }, { $setOnInsert: { userEmail: email, messageId: id, reason: 'skipped_history' } }, { upsert: true });
            pipeline.set(checkpointKey(email, id), 'skipped_history', 'EX', 604800);
        }
        const results = await pipeline.exec();
        if (results.some(([err]) => err)) throw new Error('Snapshot cache failed');
        console.log(`✅ Snapshot done — ${allMessageIds.length} emails marked as seen in Redis cache`);
    } catch (err) {
        console.error("❌ Snapshot failed:", err.response?.data?.error?.message || err.message);
        throw err;
    }
};

// OAuth callback endpoint
googleRouter.get("/auth/google/callback", async (req, res) => {
    const { code } = req.query;
    if (typeof code !== 'string' || !code) {
        return res.status(400).send("Authorization code is missing");
    }
    const state = req.query.state;
    const expected = req.session.oauthState;
    if (typeof state !== 'string' || !/^[a-f0-9]{64}$/.test(state) || typeof expected !== 'string' || state.length !== expected.length || !timingSafeEqual(Buffer.from(state), Buffer.from(expected)) || Date.now() - req.session.oauthStartedAt > 600000) return res.status(400).send('Invalid or expired OAuth state');
    delete req.session.oauthState;
    delete req.session.oauthStartedAt;

    try {
        await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
        const { tokens } = await createOAuthClient().getToken(code);
        const accessToken = tokens.access_token;

        // Fetch user profile to identify user
        const userInfoResponse = await axios.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        const userEmail = userInfoResponse.data.email.toLowerCase();
        console.log("✅ Logged in:", userEmail);

        const expiresAt = new Date(tokens.expiry_date || (Date.now() + 3600 * 1000));

        const updateFields = {
            accessToken,
            expiresAt,
            isLoggedIn: false
        };

        if (tokens.refresh_token) {
            updateFields.refreshToken = tokens.refresh_token;
        }

        // Upsert user into MongoDB
        const user = await User.findOneAndUpdate(
            { email: userEmail },
            updateFields,
            { upsert: true, new: true }
        );

        // Perform snapshot if first login
        if (!user.hasSnapshotted) {
            user.historySnapshotBefore = user.historySnapshotBefore || new Date();
            await user.save();
            await saveExistingEmailsAsCheckpoint(userEmail, accessToken);
            user.hasSnapshotted = true;
            await user.save();
        } else {
            console.log(`🔄 Returning user: ${userEmail} — token refreshed`);
        }
        user.isLoggedIn = true;
        await user.save();
        await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
        req.session.email = userEmail;
        req.session.csrfToken = randomBytes(32).toString('hex');
        await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));

        const cleanFrontendUrl = (process.env.FRONTEND_URL || "https://mail-sentinel.vercel.app").replace(/\/$/, "");
        res.redirect(`${cleanFrontendUrl}/dashboard?email=${encodeURIComponent(userEmail)}`);
    } catch (error) {
        console.error("❌ Auth error:", error.message);
        res.status(500).send("Failed to retrieve access token");
    }
});

// Helper function to send marketing/promotional email
const sendMail = async (data) => {
    try {
        const token = await getValidAccessToken(data.from);
        const transporter = nodemailer.createTransport({
            service: "gmail",
            port: 465,
            secure: true,
            auth: { user: process.env.SMTP_mail, pass: process.env.SMTP_pass }
        });

        let mailOptions = {
            from: data.from,
            to: data.to,
            subject: data.subject || "Exciting Offer",
            text: "",
            html: ""
        };

        const emailPrompt = "Generate a mail to a user about an offer and company, around 200 words. Ask if interested, not interested, or want more info. Say 'Dear User'. Name: Prity Rastogi, Company: Reach-In Box.";
        const client = await accountClient(data.from.toLowerCase());
        const response = await client.chat.completions.create({
            model: client.model,
            temperature: 0.7,
            messages: [{ role: "user", content: emailPrompt }],
        });

        const generatedText = response.choices[0].message.content;
        mailOptions.html = `
        <div style="background-color:#f5f5f5;padding:20px;border-radius:10px;text-align:center;font-family:Arial,sans-serif;">
            <h2 style="color:#333;">Exciting Offer from Reach-In Box!</h2>
            <p style="font-size:16px;color:#666;">Dear User,</p>
            <p style="font-size:16px;color:#666;">${generatedText}</p>
            <p style="font-size:16px;color:#666;">Best regards,<br/><strong>Prity Rastogi</strong><br/>Reach-In Box</p>
        </div>`;

        const output = await transporter.sendMail(mailOptions);
        console.log(`📧 Marketing email sent from ${data.from} to ${data.to}`);
        return output;
    } catch (err) {
        console.error("❌ sendMail failed:", err.message);
        throw new Error("Sending Mail Failed: " + err.message);
    }
};

// Get recent emails (Fix: corrected route path to include :email parameter)
googleRouter.get("/all-mails/:email", requireAccount, async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/messages?maxResults=50`;
        const config = {
            method: "GET",
            url,
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
        };
        const response = await axios(config);
        res.json(response.data);
    } catch (error) {
        console.error(`❌ get /all-mails failed for ${req.params.email}:`, error.message);
        res.status(500).json({ error: error.message });
    }
});

// Check status of authenticated user (Verify existence and active session token)
googleRouter.get("/auth/status/:email", requireAccount, async (req, res) => {
    try {
        const { email } = req.params;
        const normalizedEmail = email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail });
        if (!user) {
            return res.status(401).json({ authenticated: false, error: "User not found" });
        }
        if (!user.isLoggedIn) {
            return res.status(401).json({ authenticated: false, error: "User not logged in" });
        }
        try {
            await getValidAccessToken(normalizedEmail);
            return res.status(200).json({ authenticated: true, email: normalizedEmail, csrfToken: req.session.csrfToken });
        } catch (tokenErr) {
            return res.status(401).json({ authenticated: false, error: tokenErr.message });
        }
    } catch (err) {
        console.error("❌ Status check failed:", err.message);
        res.status(500).json({ authenticated: false, error: err.message });
    }
});

googleRouter.get('/auth/session', requireAccount, (req, res) => res.json({ email: req.session.email, csrfToken: req.session.csrfToken }));
googleRouter.post('/auth/logout', requireAccount, async (req, res, next) => {
    try {
        await User.updateOne({ email: req.session.email }, { $set: { isLoggedIn: false } });
        req.session.destroy(err => err ? next(err) : res.clearCookie('mailsentinel.sid', { path: '/' }).json({ loggedOut: true }));
    } catch (err) { next(err); }
});
module.exports = { googleRouter, sendMail };
