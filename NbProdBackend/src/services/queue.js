const Queue = require('bull');
const Redis = require('ioredis');

const leadQueue = new Queue('lead-processing', {
    redis: process.env.REDIS_URL,
});


// Handle queue errors
leadQueue.on('error', (err) => {
    console.error('Queue error:', err);
});

// Handle queue stalled jobs
leadQueue.on('stalled', (job) => {
    console.warn(`Job ${job.id} stalled and will be retried.`);
});

module.exports = { leadQueue };

// Create a Redis client with error handling and reconnection logic
// const redisClient = new Redis(process.env.REDIS_URL, {
//     reconnectOnError: (err) => {
//         console.error('Redis reconnectOnError:', err.message);
//         return true; // Automatically reconnect on errors
//     },
//     disconnectTimeout: 100000*10000,
//     maxRetriesPerRequest: null, // Prevent request failures during reconnection
//     enableReadyCheck: true, // Ensure Redis is ready before processing
// });

// Handle Redis client errors
// redisClient.on('error', (err) => {
//     console.error('Redis client error:', err);
// });

// // Handle Redis client reconnection
// redisClient.on('reconnecting', () => {
//     console.warn('Redis client reconnecting...');
// });

// // Periodically ping Redis to keep the connection alive
// setInterval(() => {
//     redisClient.ping().catch((err) => {
//         console.error('Redis ping failed:', err);
//     });
// }, 30000); // Ping every 30 seconds