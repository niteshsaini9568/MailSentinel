const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    email: { type: String, required: true },
    provider: { type: String, enum: ['openai', 'gemini', 'groq'], required: true },
    encryptedKey: { type: String, required: true, select: false },
}, { timestamps: true });
schema.index({ email: 1, provider: 1 }, { unique: true });
module.exports = mongoose.model('ModelProvider', schema);
