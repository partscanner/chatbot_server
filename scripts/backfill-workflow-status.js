/**
 * Backfill Workflow Status Script
 * 
 * This script finds all conversations that are missing the workflowStatus field
 * and sets them to 'new' (the default value).
 * 
 * Usage:
 *   1. Make sure MongoDB is accessible (check your .env configuration)
 *   2. Run: node scripts/backfill-workflow-status.js
 * 
 * This script is safe to run multiple times - it only updates documents
 * that have null/undefined workflowStatus.
 * 
 * The script will:
 *   - Find conversations where workflowStatus is null or doesn't exist
 *   - Set workflowStatus = 'new' for those conversations
 *   - Report how many documents were updated
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI not found in environment');
  process.exit(1);
}

async function backfillWorkflowStatus() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Get the Conversation collection directly
    const db = mongoose.connection.db;
    const conversationsCollection = db.collection('conversations');

    // Find conversations with missing or null workflowStatus
    const query = {
      $or: [
        { workflowStatus: null },
        { workflowStatus: { $exists: false } }
      ]
    };

    // Count how many need updating
    const countToUpdate = await conversationsCollection.countDocuments(query);
    console.log(`📊 Found ${countToUpdate} conversations with missing workflowStatus`);

    if (countToUpdate === 0) {
      console.log('✅ No conversations need updating');
      return;
    }

    // Perform the update
    console.log('🔄 Updating conversations...');
    const result = await conversationsCollection.updateMany(
      query,
      { $set: { workflowStatus: 'new' } }
    );

    console.log(`✅ Updated ${result.modifiedCount} conversations`);
    console.log('   - Set workflowStatus = "new" for all affected documents');

    // Verify the update
    const remainingCount = await conversationsCollection.countDocuments(query);
    if (remainingCount === 0) {
      console.log('✅ All conversations now have workflowStatus set');
    } else {
      console.warn(`⚠️  ${remainingCount} conversations still missing workflowStatus`);
    }

  } catch (error) {
    console.error('❌ Error during backfill:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB');
  }
}

// Run the backfill
backfillWorkflowStatus();

