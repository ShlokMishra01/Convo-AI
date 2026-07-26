// const mongoose = require('mongoose');

// const queueSchema = new mongoose.Schema({
//     leadId: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: 'Lead',
//         required: true
//     },
//     userId: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: 'User',
//         required: true
//     },
//     categoryId: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: 'Category',
//         required: true
//     },
//     status: {
//         type: String,
//         enum: ['unprocessed', 'processing', 'processed', 'failed'],
//         default: 'unprocessed'
//     },
//     nextCallTime: {
//         type: Date,
//         required: true
//     },
//     totalAttempts: {
//         type: Number,
//         default: 0
//     },
//     lastAttemptTime: {
//         type: Date
//     },
//     error: {
//         type: String
//     },
//     createdAt: {
//         type: Date,
//         default: Date.now
//     },
//     updatedAt: {
//         type: Date,
//         default: Date.now
//     }
// });

// // Update the updatedAt field before saving
// queueSchema.pre('save', function(next) {
//     this.updatedAt = new Date();
//     next();
// });

// const Queue = mongoose.model('Queue', queueSchema);

// module.exports = Queue; 