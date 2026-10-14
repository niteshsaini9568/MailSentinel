const { redisConnection } = require('../middlewares/redisMiddlewares');
const { Queue } = require('bullmq');
const express = require('express');
const { requireAccount } = require('../middlewares/auth');
const { messageIdentity } = require('../utils/messageIdentity');
const mailRouter = express.Router();
const sendMailQueue = new Queue('email-queue', { connection: redisConnection });
mailRouter.post('/send/:id', requireAccount, async (req, res, next) => {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid message ID' });
    try {
        await sendMailQueue.add('Email to selected user', { from: req.session.email, id: req.params.id },
            { jobId: messageIdentity(req.session.email, req.params.id), removeOnComplete: true });
        res.status(202).json({ message: 'Mail processing queued' });
    } catch (err) { next(err); }
});
module.exports = { mailRouter };
