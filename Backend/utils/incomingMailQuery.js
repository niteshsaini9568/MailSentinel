function incomingMailQuery(user) {
    const cutoff = user.historySnapshotBefore || user.createdAt;
    // Include the boundary second; processIncomingEmail checks the exact timestamp.
    return `is:unread in:inbox${cutoff ? ` after:${Math.floor(new Date(cutoff).getTime() / 1000)}` : ''}`;
}
module.exports = { incomingMailQuery };
