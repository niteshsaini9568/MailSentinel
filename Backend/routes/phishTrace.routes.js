const express = require('express');
const axios = require('axios');
const User = require('../models/User.model');
const EmailLog = require('../models/EmailLog.model');
const { redisConnection } = require('../middlewares/redisMiddlewares');
const { getValidAccessToken } = require('../utils/tokenManager');
const { assessEmail, validateSettings } = require('../utils/phishTrace');
const { messageIdentity } = require('../utils/messageIdentity');
const phishTraceRouter = express.Router();

phishTraceRouter.get('/settings', async (req, res, next) => {
    try {
        const user = await User.findOne({ email: req.session.email });
        if (!user) return res.status(404).json({ error: 'Account not found' });
        res.json({ settings: user.phishTrace || { enabled: false, organisations: [] } });
    } catch (err) { next(err); }
});
phishTraceRouter.put('/settings', async (req, res, next) => {
    let settings;
    try { settings = validateSettings(req.body); } catch (err) { return res.status(400).json({ error: err.message }); }
    try {
        const user = await User.findOneAndUpdate({ email: req.session.email }, { $set: { phishTrace: settings } }, { new: true, runValidators: true });
        if (!user) return res.status(404).json({ error: 'Account not found' });
        res.json({ settings: user.phishTrace });
    } catch (err) { next(err); }
});
phishTraceRouter.post('/messages/:messageId/retry', async (req, res, next) => {
    try {
        const email = req.session.email;
        const id = req.params.messageId;
        if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return res.status(400).json({ error: 'Invalid message ID' });
        const log = await EmailLog.findOne({ userEmail: email, messageId: id });
        if (!log) return res.status(404).json({ error: 'Processed message not found' });
        const user = await User.findOne({ email });
        if (!user?.phishTrace?.enabled) return res.status(409).json({ error: 'Enable PhishTrace in settings first' });
        const permit = await redisConnection.set(`phishtrace-retry:${messageIdentity(email, 'account')}`, '1', 'EX', 60, 'NX');
        if (!permit) return res.status(429).json({ error: 'Wait one minute between assessment retries' });
        const token = await getValidAccessToken(email);
        const { data } = await axios.get(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 });
        const phishTrace = await assessEmail(data, user.phishTrace, { account: email });
        await EmailLog.updateOne({ _id: log._id, userEmail: email }, { $set: { phishTrace }, $unset: { phishTraceFeedback: '', feedbackAt: '' } }, { runValidators: true });
        res.json({ phishTrace });
    } catch (err) { next(err); }
});
phishTraceRouter.post('/messages/:messageId/feedback', async (req, res, next) => {
    if (!['incorrect_warning', 'missed_warning', 'helpful'].includes(req.body.feedback)) return res.status(400).json({ error: 'Invalid feedback' });
    try {
        const result = await EmailLog.updateOne({ userEmail: req.session.email, messageId: req.params.messageId }, { $set: { phishTraceFeedback: req.body.feedback, feedbackAt: new Date() } });
        if (!result.matchedCount) return res.status(404).json({ error: 'Message not found' });
        res.json({ saved: true });
    } catch (err) { next(err); }
});
module.exports = { phishTraceRouter };
