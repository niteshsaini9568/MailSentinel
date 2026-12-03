const { normaliseEmail } = require('./normaliseEmail');
const { messageIdentity } = require('./messageIdentity');

const NO_REPLY_SENDER = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster|bounces?|notifications?)([+-].*)?@/i;

// Mail that must never get an AI reply: our own mail (reply loops), bulk/list mail and other robots (RFC 3834).
function skipReason(message, mail, account) {
    const headers = new Map((message.payload?.headers || []).map(h => [String(h.name).toLowerCase(), String(h.value || '').trim().toLowerCase()]));
    if (!mail.from || mail.from === account) return 'skipped_self';
    if (NO_REPLY_SENDER.test(mail.from)) return 'skipped_automated';
    if (headers.has('auto-submitted') && headers.get('auto-submitted') !== 'no') return 'skipped_automated';
    if (/^(bulk|list|junk|auto_reply)$/.test(headers.get('precedence') || '')) return 'skipped_automated';
    if (['list-id', 'list-unsubscribe', 'x-autoreply', 'x-autorespond', 'x-auto-response-suppress'].some(h => headers.has(h))) return 'skipped_automated';
    return null;
}

async function processIncomingEmail(email, id, deps) {
    const { logs, checkpoints, loadUser, fetchMessage, assess, classify, act } = deps;
    const identity = messageIdentity(email, id);
    if (await checkpoints.exists({ _id: identity })) return;
    if (await logs.exists({ userEmail: email, messageId: id })) return;
    const user = await loadUser(email);
    if (!user?.isLoggedIn || !user.hasSnapshotted) return;
    const skip = reason => checkpoints.updateOne({ _id: identity }, { $setOnInsert: { userEmail: email, messageId: id, reason } }, { upsert: true });
    const message = await fetchMessage(email, id);
    // No cutoff means we cannot tell new mail from history: process nothing rather than the whole inbox.
    if (!user.processMailAfter || !(Number(message.internalDate) >= new Date(user.processMailAfter).getTime())) return skip('skipped_history');
    const mail = normaliseEmail(message, email);
    const reason = skipReason(message, mail, email);
    if (reason) return skip(reason);
    const phishTrace = user.phishTrace?.enabled ? await assess(mail, user.phishTrace) : undefined;
    // Deterministic _id uses Mongo's existing unique index; legacy rows are left untouched.
    const record = { _id: identity.slice(0, 24), userEmail: email, messageId: id, id,
        senderEmail: mail.from, subject: mail.subject, snippet: String(message.snippet || '').slice(0, 1000),
        phishTrace, processingState: 'assessed', processedAt: new Date() };
    const inserted = await logs.updateOne({ _id: record._id }, { $setOnInsert: record }, { upsert: true, runValidators: true });
    if (!inserted.upsertedCount) return;
    let label;
    try {
        const context = mail.sources.map(s => `${s.id}: ${s.text}`).join('\n').slice(0, 3000);
        label = await classify(email, context);
    } catch (err) {
        console.error(`Classifying ${id} failed:`, err.message);
        await logs.updateOne({ _id: record._id }, { $set: { processingState: 'failed', actionError: 'Category unavailable; assessment preserved, no reply attempted' } });
        return;
    }
    await logs.updateOne({ _id: record._id }, { $set: { label: label.name, labelColor: label.color, processingState: 'action_started' } });
    let actionResult;
    try {
        await act(email, id, mail, label);
        actionResult = { autoReplied: !label.noReply && !!label.autoReply, savedToDraft: !label.noReply && !label.autoReply, processingState: 'complete' };
    } catch (err) {
        console.error(`Action on ${id} (${label.name}) failed:`, err.response?.data?.error?.message || err.message);
        // shortcut: uncertain Gmail actions are not replayed; add provider reconciliation before enabling action retries.
        actionResult = { processingState: 'failed', actionError: 'Reply generation or mailbox action failed; automatic replay suppressed' };
    }
    await logs.updateOne({ _id: record._id }, { $set: actionResult });
}
module.exports = { processIncomingEmail, skipReason };
