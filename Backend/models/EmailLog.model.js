const mongoose = require("mongoose");

const EmailLogSchema = new mongoose.Schema({
    phishTrace: { type: require('./PhishTrace.schema'), default: undefined },
    phishTraceFeedback: { type: String, enum: ['incorrect_warning', 'missed_warning', 'helpful'] },
    feedbackAt: Date,
    processingState: { type: String, enum: ['assessed', 'action_started', 'complete', 'failed'] },
    actionError: String,
    userEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        index: true
    },
    id: {
        type: String,
        required: true,
        index: true
    },
    messageId: {
        type: String,
        required: true,
        index: true
    },
    senderEmail: {
        type: String,
        required: true
    },
    subject: {
        type: String
    },
    label: {
        type: String
    },
    labelColor: {
        type: String
    },
    autoReplied: {
        type: Boolean,
        default: false
    },
    savedToDraft: {
        type: Boolean,
        default: false
    },
    snippet: {
        type: String
    },
    processedAt: {
        type: Date,
        default: Date.now,
        index: true
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("EmailLog", EmailLogSchema);
