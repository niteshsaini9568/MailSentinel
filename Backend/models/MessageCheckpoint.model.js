const mongoose = require('mongoose');
module.exports = mongoose.model('MessageCheckpoint', new mongoose.Schema({
    _id: String,
    userEmail: { type: String, required: true },
    messageId: { type: String, required: true },
    reason: { type: String, enum: ['skipped_history', 'skipped_self', 'skipped_automated'], required: true },
}, { timestamps: true }));
