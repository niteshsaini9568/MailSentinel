const { normaliseEmail } = require('./normaliseEmail');
const { messageIdentity, checkpointKey } = require('./messageIdentity');

async function processIncomingEmail(email, id, deps) {
    const { logs, checkpoints, redis, loadUser, fetchMessage, assess, classify, act } = deps;
    const identity = messageIdentity(email, id);
    if (await checkpoints.exists({ _id: identity })) return;
    if (await logs.exists({ userEmail: email, messageId: id })) return;
    const user = await loadUser(email);
    if (!user?.isLoggedIn || !user.hasSnapshotted) return;
    const message = await fetchMessage(email, id);
    const historyBefore = user.historySnapshotBefore || user.createdAt;
    if (historyBefore && Number(message.internalDate) < new Date(historyBefore).getTime()) {
        await checkpoints.updateOne({ _id: identity }, { $setOnInsert: { userEmail: email, messageId: id, reason: 'skipped_history' } }, { upsert: true });
        return;
    }
    const mail = normaliseEmail(message, email);
    const phishTrace = user.phishTrace?.enabled ? await assess(mail, user.phishTrace) : undefined;
    // Deterministic _id uses Mongo's existing unique index; legacy rows are left untouched.
    const record = { _id: identity.slice(0, 24), userEmail: email, messageId: id, id,
        senderEmail: mail.from || '(unavailable)', subject: mail.subject, snippet: String(message.snippet || '').slice(0, 1000),
        phishTrace, processingState: 'assessed', processedAt: new Date() };
    const inserted = await logs.updateOne({ _id: record._id }, { $setOnInsert: record }, { upsert: true, runValidators: true });
    if (!inserted.upsertedCount) return;
    let label;
    try {
        const context = mail.sources.map(s => `${s.id}: ${s.text}`).join('\n').slice(0, 3000);
        label = await classify(email, context);
    } catch {
        await logs.updateOne({ _id: record._id }, { $set: { processingState: 'failed', actionError: 'Category unavailable; assessment preserved, no reply attempted' } });
        await redis.set(checkpointKey(email, id), 'completed', 'EX', 604800);
        return;
    }
    await logs.updateOne({ _id: record._id }, { $set: { label: label.name, labelColor: label.color, processingState: 'action_started' } });
    let actionResult;
    if (mail.from) {
        try {
            await act(email, id, mail, label);
            actionResult = { autoReplied: !!label.autoReply, savedToDraft: !label.autoReply, processingState: 'complete' };
        } catch {
            // shortcut: uncertain Gmail actions are not replayed; add provider reconciliation before enabling action retries.
            actionResult = { processingState: 'failed', actionError: 'Reply generation or mailbox action failed; automatic replay suppressed' };
        }
    } else actionResult = { processingState: 'failed', actionError: 'Sender unavailable; no reply attempted' };
    await logs.updateOne({ _id: record._id }, { $set: actionResult });
    await redis.set(checkpointKey(email, id), 'completed', 'EX', 604800);
}
module.exports = { processIncomingEmail };
