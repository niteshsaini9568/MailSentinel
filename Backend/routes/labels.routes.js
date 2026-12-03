const express = require("express");
const axios = require("axios");
const { accountClient } = require("../utils/modelProviders");
const CustomLabel = require("../models/CustomLabel.model");
const EmailLog = require("../models/EmailLog.model");
const { getValidAccessToken } = require("../utils/tokenManager");

require("dotenv").config();

const labelsRouter = express.Router();
const { requireAccount } = require('../middlewares/auth');
labelsRouter.use(requireAccount);
labelsRouter.param('email', (req, res, next) => requireAccount(req, res, next));

const GMAIL_COLOR_MAP = {
    "#2563eb": { textColor: "#ffffff", backgroundColor: "#4a86e8" },
    "#dc2626": { textColor: "#ffffff", backgroundColor: "#fb4c2f" },
    "#059669": { textColor: "#ffffff", backgroundColor: "#16a766" },
    "#d97706": { textColor: "#ffffff", backgroundColor: "#ffad47" },
    "#7c3aed": { textColor: "#ffffff", backgroundColor: "#a479e2" },
    "#db2777": { textColor: "#ffffff", backgroundColor: "#e07798" },
    "#ff4444": { textColor: "#ffffff", backgroundColor: "#fb4c2f" },
    "#ff9900": { textColor: "#ffffff", backgroundColor: "#ffad47" },
    "#00aa00": { textColor: "#ffffff", backgroundColor: "#16a766" },
    "#0066cc": { textColor: "#ffffff", backgroundColor: "#4a86e8" },
    "#9900cc": { textColor: "#ffffff", backgroundColor: "#a479e2" },
    "#cc0066": { textColor: "#ffffff", backgroundColor: "#e07798" },
    // Frontend Tailwind color palette mappings:
    "#3b82f6": { textColor: "#ffffff", backgroundColor: "#4a86e8" }, // blue
    "#8b5cf6": { textColor: "#ffffff", backgroundColor: "#a479e2" }, // violet
    "#10b981": { textColor: "#ffffff", backgroundColor: "#16a766" }, // emerald
    "#f59e0b": { textColor: "#ffffff", backgroundColor: "#ffad47" }, // amber
    "#f97316": { textColor: "#ffffff", backgroundColor: "#ffad47" }, // orange
    "#fb7185": { textColor: "#ffffff", backgroundColor: "#e07798" }, // rose
};

const DEFAULT_GMAIL_COLOR = { textColor: "#ffffff", backgroundColor: "#4a86e8" };

// GET all custom labels for a user
labelsRouter.get("/:email", async (req, res) => {
    try {
        const { email } = req.params;
        const labels = await CustomLabel.find({ userEmail: email.toLowerCase() });
        res.status(200).json({ labels });
    } catch (err) {
        console.error("❌ Get labels failed:", err.message);
        res.status(500).json({ error: err.message });
    }
});

// CREATE a new custom label
labelsRouter.post("/:email", async (req, res) => {
    try {
        const { email } = req.params;
        let { name, description, color, autoReply, replyText } = req.body;

        if (typeof name !== 'string' || !name.trim() || name.trim().length > 60 || typeof description !== 'string' || !description.trim() || description.length > 1000) {
            return res.status(400).json({ error: "Name (max 60 characters) and description (max 1000) are required" });
        }
        if (replyText !== undefined && (typeof replyText !== 'string' || replyText.length > 1000)) {
            return res.status(400).json({ error: "Reply guidance must be at most 1000 characters" });
        }
        name = name.trim();

        // Check if label already exists in DB (case-insensitive, no user input in a regex)
        const normalizedEmail = email.toLowerCase();
        const exists = await CustomLabel.findOne({ userEmail: normalizedEmail, name }).collation({ locale: 'en', strength: 2 });
        if (exists) {
            return res.status(400).json({ error: `Label "${name}" already exists` });
        }

        // ── Step 1: Enhance description with the selected provider ──
        console.log(`🤖 Enhancing label description for "${name}"...`);
        const client = await accountClient(normalizedEmail);
        const enhanceResponse = await client.chat.completions.create({
            model: client.model,
            temperature: 0.3,
            messages: [{
                role: "user",
                content: `You are helping build an email classification system. 
A user wants to create a label called "${name}" with this description: "${description}"

Rewrite this into a precise, detailed classification rule (2-3 sentences) that clearly describes:
1. What kind of emails should be classified under this label
2. Key signals or keywords to look for
3. The intent/tone of such emails

Output ONLY the classification rule, nothing else. No preamble, no explanation.`
            }]
        });

        const enhancedPrompt = enhanceResponse.choices[0].message.content.trim();
        console.log(`✅ Enhanced prompt: ${enhancedPrompt}`);

        // ── Step 2: Get auth token ──
        const token = await getValidAccessToken(email);

        // ── Step 3: Map color to Gmail's accepted palette ──
        const normalizedColor = (color || "").toLowerCase();
        const gmailColor = GMAIL_COLOR_MAP[normalizedColor] || DEFAULT_GMAIL_COLOR;

        console.log(`🎨 Mapping color ${color} → Gmail background: ${gmailColor.backgroundColor}`);

        // ── Step 4: Create label in Gmail ──
        let gmailLabelId = null;
        try {
            const gmailRes = await axios.post(
                `https://gmail.googleapis.com/gmail/v1/users/${email}/labels`,
                {
                    name,
                    labelListVisibility: "labelShow",
                    messageListVisibility: "show",
                    color: gmailColor,
                },
                {
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${token}`,
                    },
                }
            );
            gmailLabelId = gmailRes.data.id;
            console.log(`✅ Gmail label created: ${gmailLabelId} with color ${gmailColor.backgroundColor}`);
        } catch (gmailErr) {
            // Label may already exist — find it by name
            console.log(`⚠️  Gmail label creation failed — checking if it already exists...`);
            try {
                const existing = await axios.get(
                    `https://gmail.googleapis.com/gmail/v1/users/${email}/labels`,
                    { headers: { "Authorization": `Bearer ${token}` } }
                );
                const found = existing.data.labels.find(
                    (l) => l.name.toLowerCase() === name.toLowerCase()
                );
                if (found) {
                    gmailLabelId = found.id;
                    console.log(`✅ Found existing Gmail label: ${gmailLabelId}`);

                    // Update the existing label's color to match what user picked
                    await axios.patch(
                        `https://gmail.googleapis.com/gmail/v1/users/${email}/labels/${gmailLabelId}`,
                        { color: gmailColor },
                        {
                            headers: {
                                "Content-Type": "application/json",
                                "Authorization": `Bearer ${token}`,
                            },
                        }
                    );
                    console.log(`✅ Updated existing Gmail label color to ${gmailColor.backgroundColor}`);
                }
            } catch (findErr) {
                console.error("❌ Could not find/update existing Gmail label:", findErr.message);
            }
        }

        // ── Step 5: Save to MongoDB ──
        const newLabel = new CustomLabel({
            userEmail: normalizedEmail,
            name,
            description,
            enhancedPrompt,
            color: GMAIL_COLOR_MAP[normalizedColor] ? normalizedColor : "#2563eb",
            // Sending is opt-in: a rule saves drafts unless the user explicitly enables auto-reply.
            autoReply: autoReply === true,
            replyText: replyText || "",
            gmailLabelId
        });

        await newLabel.save();

        console.log(`✅ Custom label "${name}" saved for ${email}`);
        res.status(201).json({ message: "Label created successfully", label: newLabel });

    } catch (err) {
        console.error("❌ Create label failed:", err.message);
        res.status(500).json({ error: err.message });
    }
});

// DELETE a custom label
labelsRouter.delete("/:email/:labelId", async (req, res) => {
    try {
        const { email, labelId } = req.params;
        const query = { userEmail: email.toLowerCase(), _id: labelId };
        const label = await CustomLabel.findOne(query);
        if (!label) {
            return res.status(404).json({ error: "Label not found" });
        }
        if (label.gmailLabelId) {
            const token = await getValidAccessToken(query.userEmail);
            try {
                await axios.delete(
                    `https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(query.userEmail)}/labels/${encodeURIComponent(label.gmailLabelId)}`,
                    { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 }
                );
            } catch (err) {
                if (err.response?.status !== 404) {
                    return res.status(502).json({ error: 'Could not delete the Gmail label. The rule was kept so you can retry.' });
                }
            }
        }
        await CustomLabel.findOneAndDelete(query);
        res.status(200).json({ message: "Rule and linked Gmail label deleted" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH toggle autoReply for a label
labelsRouter.patch("/:email/:labelId", async (req, res) => {
    try {
        const { email, labelId } = req.params;
        const { autoReply } = req.body;
        if (typeof autoReply !== 'boolean') return res.status(400).json({ error: "autoReply must be true or false" });

        const label = await CustomLabel.findOneAndUpdate(
            { userEmail: email.toLowerCase(), _id: labelId },
            { autoReply },
            { new: true }
        );

        if (!label) {
            return res.status(404).json({ error: "Label not found" });
        }

        console.log(`✅ Label "${label.name}" autoReply → ${autoReply}`);
        res.status(200).json({ message: "Label updated", label });
    } catch (err) {
        console.error("❌ Patch label failed:", err.message);
        res.status(500).json({ error: err.message });
    }
});

// GET processed emails log for a user
labelsRouter.get("/:email/emails/log", async (req, res) => {
    try {
        const { email } = req.params;
        const log = await EmailLog.find({ userEmail: email.toLowerCase() }).sort({ processedAt: -1 }).limit(100);
        res.status(200).json({ emails: log });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = { labelsRouter };
