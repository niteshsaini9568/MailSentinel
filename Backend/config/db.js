const mongoose = require("mongoose");

// Cached across requests (and warm serverless invocations); a failed attempt is retried on the next call.
let connecting;
function connectDB() {
    if (mongoose.connection.readyState === 1) return Promise.resolve();
    connecting ||= mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/mailsentinel", { serverSelectionTimeoutMS: 10000 })
        .then(() => console.log(`MongoDB connected: ${mongoose.connection.host}`))
        .catch(err => { connecting = null; console.error(`MongoDB connection error: ${err.message}`); throw err; });
    return connecting;
}

module.exports = connectDB;
