const { Schema } = require('mongoose');
const evidence = new Schema({ sourceId: { type: String, required: true, maxlength: 100 }, quote: { type: String, required: true, maxlength: 600 } }, { _id: false });
const finding = new Schema({
    kind: { type: String, enum: ['credential_request', 'payment_change', 'urgency_risky_request', 'sender_reply_mismatch', 'link_mismatch', 'unexpected_domain', 'lookalike_domain', 'unconfirmed_request'], required: true },
    origin: { type: String, enum: ['rule', 'llm'], required: true }, explanation: String, evidence: [evidence],
}, { _id: false });
module.exports = new Schema({
    status: { type: String, enum: ['suspicious', 'review_needed', 'no_major_indicators_found', 'not_assessed'], required: true },
    coverage: { type: String, enum: ['complete', 'partial', 'unavailable'], required: true }, findings: [finding],
    ruleStatus: { type: String, enum: ['complete', 'unavailable'] }, llmStatus: { type: String, enum: ['complete', 'invalid', 'unavailable'] },
    unavailableChecks: [String], truncationReasons: [String], ruleVersion: String, promptVersion: String, policyVersion: String,
    provider: String, model: String, inputHash: String, assessedAt: Date,
}, { _id: false });
