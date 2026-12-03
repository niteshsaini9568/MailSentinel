const mongoose = require("mongoose");

const CustomLabelSchema = new mongoose.Schema({
    userEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
        index: true
    },
    name: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    enhancedPrompt: {
        type: String
    },
    color: {
        type: String,
        default: "#2563eb"
    },
    autoReply: {
        type: Boolean,
        default: false
    },
    replyText: {
        type: String
    },
    gmailLabelId: {
        type: String
    }
}, {
    timestamps: true
});

// Ensure a user cannot create labels with the same name (case-insensitive)
CustomLabelSchema.index({ userEmail: 1, name: 1 }, { unique: true });

// Map _id to id for frontend compatibility
CustomLabelSchema.virtual("id").get(function() {
    return this._id.toHexString();
});

CustomLabelSchema.set("toJSON", { virtuals: true });
CustomLabelSchema.set("toObject", { virtuals: true });

module.exports = mongoose.model("CustomLabel", CustomLabelSchema);
