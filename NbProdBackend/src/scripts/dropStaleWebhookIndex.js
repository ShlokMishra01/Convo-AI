/**
 * Migration script to drop the stale `user_1_provider_1` index from leadsourceconnections.
 * The field was renamed from `user` to `userId`, leaving a ghost unique index that blocks
 * new webhook connections with a duplicate key error (user: null).
 *
 * Usage: node src/scripts/dropStaleWebhookIndex.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const dbConnection = require('../config/dbConnection');

async function run() {
  try {
    await dbConnection();

    const collection = mongoose.connection.db.collection('leadsourceconnections');
    const indexes = await collection.indexes();
    console.log('Current indexes:', indexes.map(i => ({ name: i.name, key: i.key })));

    const stale = indexes.find(i => i.name === 'user_1_provider_1');

    if (stale) {
      await collection.dropIndex('user_1_provider_1');
      console.log('✅ Dropped stale index user_1_provider_1');
    } else {
      console.log('✅ Stale index not found — nothing to do');
    }

    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err);
    process.exit(1);
  }
}

run();
