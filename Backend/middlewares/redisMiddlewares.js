const Redis = require("ioredis");
require("dotenv").config()

const redisConnectionOptions = {
    port: process.env.redis_port,
    host: process.env.redis_host,
};

if (process.env.redis_pass) {
    redisConnectionOptions.password = process.env.redis_pass;
}

// Only enable TLS if explicitly configured in environment variables
if (process.env.redis_tls === "true") {
    redisConnectionOptions.tls = {};
}

const redisConnection = new Redis(redisConnectionOptions, {
    maxRetriesPerRequest: null
});

module.exports = {
    redisConnection
}
