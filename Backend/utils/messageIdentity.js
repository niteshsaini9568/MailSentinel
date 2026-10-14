const { createHash } = require('node:crypto');
function messageIdentity(email, id) {
    return createHash('sha256').update(JSON.stringify([email.toLowerCase(), id])).digest('hex');
}
function checkpointKey(email, id) { return `processed:${messageIdentity(email, id)}`; }
module.exports = { messageIdentity, checkpointKey };
