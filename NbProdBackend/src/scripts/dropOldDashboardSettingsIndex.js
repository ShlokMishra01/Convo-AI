/**
 * Migration script to drop old dashboard settings index
 * Run this once to fix the duplicate key error
 * 
 * Usage: node src/scripts/dropOldDashboardSettingsIndex.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const dbConnection = require('../config/dbConnection');

async function dropOldIndex() {
  try {
    await dbConnection();
    
    const collection = mongoose.connection.db.collection('dashboardsettings');
    
    // Get all indexes
    const indexes = await collection.indexes();
    console.log('Current indexes:', indexes.map(idx => ({ name: idx.name, key: idx.key })));
    
    // Find and drop the old index that doesn't include categoryId
    const oldIndex = indexes.find(idx => 
      idx.key && 
      idx.key.agencyId === 1 && 
      idx.key.userId === 1 && 
      !idx.key.categoryId &&
      idx.name !== 'agencyId_1_userId_1_categoryId_1'
    );
    
    if (oldIndex) {
      console.log(`Dropping old index: ${oldIndex.name}`);
      await collection.dropIndex(oldIndex.name);
      console.log('✅ Old index dropped successfully');
    } else {
      console.log('✅ No old index found - database is already up to date');
    }
    
    // Verify new index exists
    const newIndexes = await collection.indexes();
    const hasNewIndex = newIndexes.some(idx => 
      idx.key && 
      idx.key.agencyId === 1 && 
      idx.key.userId === 1 && 
      idx.key.categoryId === 1
    );
    
    if (hasNewIndex) {
      console.log('✅ New index with categoryId exists');
    } else {
      console.log('⚠️  Warning: New index with categoryId not found');
    }
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

dropOldIndex();
