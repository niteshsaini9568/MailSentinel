// Unread inbox mail from other people since the cutoff. Promotions/social/forums never need an AI reply.
function incomingMailQuery(user) {
    // Include the boundary second; processIncomingEmail checks the exact timestamp.
    return `is:unread in:inbox -from:me -category:promotions -category:social -category:forums after:${Math.floor(new Date(user.processMailAfter).getTime() / 1000)}`;
}
module.exports = { incomingMailQuery };
