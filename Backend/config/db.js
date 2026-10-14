const mongoose = require("mongoose");
require("dotenv").config();

const connectDB = async () => {
    try {
        const connString = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/mailsentinel";
        await mongoose.connect(connString);
        console.log(`🔌 MongoDB Connected: ${mongoose.connection.host}`);
    } catch (err) {
        console.error(`❌ MongoDB connection error: ${err.message}`);
        process.exit(1);
    }
};

module.exports = connectDB;
