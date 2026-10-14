const express = require("express");
const axios = require("axios");
const { getValidAccessToken } = require("../utils/tokenManager");
const { sendMail } = require("./googleAuth.routes");

const messageRouter = express.Router();
const { requireAccount } = require('../middlewares/auth');
messageRouter.use(requireAccount);
messageRouter.param('email', (req, res, next) => requireAccount(req, res, next));
messageRouter.use(express.json());

// Send manual promotional/marketing email
messageRouter.post("/send-mail", async (req, res) => {
    try {
        const data = await sendMail({ ...req.body, from: req.session.email });
        res.status(200).json({ msg: "Email Sent Successfully", data });
    } catch (err) {
        console.error("❌ Send mail route error:", err.message);
        res.status(400).json({ error: err.message });
    }
});

// Fetch all drafts from Gmail
messageRouter.get("/all-draft/:email", async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/drafts`;
        const response = await axios.get(url, {
            headers: { Authorization: `Bearer ${token}` }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Get drafts failed for ${req.params.email}:`, err.message);
        res.status(500).json({ error: err.message });
    }
});

// Read a single message content
messageRouter.get("/read-mail/:email/message/:message", async (req, res) => {
    try {
        const { email, message: messageId } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/messages/${messageId}`;
        const response = await axios.get(url, {
            headers: { Authorization: `Bearer ${token}` }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Read mail failed for msg ${req.params.message}:`, err.message);
        res.status(500).json({ error: err.message });
    }
});

// Get a list of messages
messageRouter.get("/getMail/:email", async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/messages?maxResults=50`;
        const response = await axios.get(url, {
            headers: { Authorization: `Bearer ${token}` }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Get mails failed for ${req.params.email}:`, err.message);
        res.status(500).json({ error: err.message });
    }
});

// Get user profile information from Gmail
messageRouter.get("/userData/:email", async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/profile`;
        const response = await axios.get(url, {
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Get user data failed for ${req.params.email}:`, err.message);
        res.status(500).json({ error: err.message });
    }
});

// Create label directly in Gmail
messageRouter.post("/createLabel/:email", async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const label = req.body;
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/labels`;
        const response = await axios.post(url, label, {
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Create label failed for ${req.params.email}:`, err.message);
        res.status(400).json({ error: err.message });
    }
});

// Modify labels (add/remove) on a specific Gmail message (Fix: removed duplicate route mapping)
messageRouter.post("/addLabel/:email/messages/:id", async (req, res) => {
    try {
        const { email, id } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/messages/${id}/modify`;
        const response = await axios.post(url, req.body, {
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Add label failed for msg ${req.params.id}:`, err.message);
        res.status(400).json({ error: err.message });
    }
});

// Fetch label details
messageRouter.get("/getLabel/:email/:labelId", async (req, res) => {
    try {
        const { email, labelId } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/labels/${labelId}`;
        const response = await axios.get(url, {
            headers: { Authorization: `Bearer ${token}` }
        });
        res.status(200).json(response.data);
    } catch (err) {
        console.error(`❌ Get label info failed for label ${req.params.labelId}:`, err.message);
        res.status(400).json({ error: err.message });
    }
});

module.exports = {
    messageRouter
};
