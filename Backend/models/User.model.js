const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
    activeModelProvider: { type: String, enum: ['openai', 'gemini', 'groq', null], default: null },
    phishTrace: {
        enabled: { type: Boolean, default: false },
        organisations: { type: [{
            _id: false, id: String, name: String, aliases: [String],
            domains: [{ _id: false, domain: String, allowSubdomains: Boolean }],
        }], default: [] },
    },
    processMailAfter: Date,
    phishTraceRetryAt: Date,
    gmailWatchExpiresAt: Date,
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    accessToken: {
        type: String,
        required: true
    },
    refreshToken: {
        type: String
    },
    expiresAt: {
        type: Date,
        required: true
    },
    isLoggedIn: {
        type: Boolean,
        default: true
    },
    hasSnapshotted: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

module.exports = mongoose.model("User", UserSchema);
