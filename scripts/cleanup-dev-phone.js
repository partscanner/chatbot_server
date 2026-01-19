#!/usr/bin/env node

/**
 * DEV DB Cleanup Script - Delete all data for a specific phone number
 * 
 * SAFETY GUARDS:
 * - Only runs in development environment
 * - Validates DB name contains "_dev" or similar dev indicators
 * - Requires explicit --confirm flag
 * - Prints banner of what will be deleted before execution
 * - Refuses to run if production indicators detected
 * 
 * Usage:
 *   node scripts/cleanup-dev-phone.js <phone> --confirm
 * 
 * Example:
 *   node scripts/cleanup-dev-phone.js 972557700847 --confirm
 */

import mongoose from 'mongoose';
import config from '../src/config/runtimeEnv.js';

// Import models
import User from '../src/models/User.js';
import Session from '../src/models/Session.js';
import Conversation from '../src/models/Conversation.js';
import ConversationMessage from '../src/models/ConversationMessage.js';
import Message from '../src/models/Message.js';
import PartRequest from '../src/models/PartRequest.js';

// ============================================================================
// Parse Arguments
// ============================================================================

const args = process.argv.slice(2);
const phone = args[0];
const confirmFlag = args.includes('--confirm');

if (!phone) {
  console.error('❌ Error: Phone number required');
  console.error('\nUsage: node scripts/cleanup-dev-phone.js <phone> --confirm');
  console.error('Example: node scripts/cleanup-dev-phone.js 972557700847 --confirm');
  process.exit(1);
}

// Normalize phone (remove non-digits)
const normalizedPhone = phone.replace(/\D/g, '');

if (!/^\d{10,15}$/.test(normalizedPhone)) {
  console.error('❌ Error: Invalid phone number format');
  console.error(`   Received: ${phone}`);
  console.error(`   Expected: 10-15 digits (e.g., 972557700847)`);
  process.exit(1);
}

// ============================================================================
// Safety Guards
// ============================================================================

console.log('');
console.log('╔══════════════════════════════════════════════════════════════════╗');
console.log('║          DEV DB CLEANUP SCRIPT - SAFETY VERIFICATION             ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');
console.log('');

// Check 1: APP_ENV must be development
if (config.appEnv !== 'development') {
  console.error('❌ SAFETY CHECK FAILED: APP_ENV is not "development"');
  console.error(`   Current APP_ENV: ${config.appEnv}`);
  console.error('');
  console.error('   This script ONLY runs in development environment.');
  console.error('   To fix: Set APP_ENV=development in your .env file');
  console.error('');
  process.exit(1);
}
console.log('✅ Safety Check 1: APP_ENV = development');

// Check 2: NODE_ENV should be development
if (config.nodeEnv === 'production') {
  console.error('❌ SAFETY CHECK FAILED: NODE_ENV is "production"');
  console.error(`   Current NODE_ENV: ${config.nodeEnv}`);
  console.error('');
  console.error('   This script refuses to run when NODE_ENV=production');
  console.error('');
  process.exit(1);
}
console.log(`✅ Safety Check 2: NODE_ENV = ${config.nodeEnv}`);

// Check 3: MongoDB URI must contain dev indicators
const mongoUri = config.mongodbUri;
const devIndicators = ['_dev', '-dev', 'dev-', 'dev.', '.dev', 'development', 'staging', 'test'];
const hasDevIndicator = devIndicators.some(indicator => 
  mongoUri.toLowerCase().includes(indicator)
);

if (!hasDevIndicator) {
  console.error('❌ SAFETY CHECK FAILED: MongoDB URI does not contain dev indicators');
  console.error(`   Current URI: ${mongoUri.replace(/:[^:@]+@/, ':***@')}`);
  console.error(`   Expected one of: ${devIndicators.join(', ')}`);
  console.error('');
  console.error('   This prevents accidental deletion in production database.');
  console.error('');
  process.exit(1);
}
console.log('✅ Safety Check 3: MongoDB URI contains dev indicator');

// Check 4: Refuse if URI contains production indicators
const prodIndicators = ['prod', 'production', 'prd'];
const hasProdIndicator = prodIndicators.some(indicator => 
  mongoUri.toLowerCase().includes(indicator)
);

if (hasProdIndicator) {
  console.error('❌ SAFETY CHECK FAILED: MongoDB URI contains production indicators');
  console.error(`   Current URI: ${mongoUri.replace(/:[^:@]+@/, ':***@')}`);
  console.error(`   Found one of: ${prodIndicators.join(', ')}`);
  console.error('');
  console.error('   This script REFUSES to run against production database.');
  console.error('');
  process.exit(1);
}
console.log('✅ Safety Check 4: No production indicators in URI');

console.log('');
console.log('─────────────────────────────────────────────────────────────────');
console.log('✅ ALL SAFETY CHECKS PASSED');
console.log('─────────────────────────────────────────────────────────────────');
console.log('');

// ============================================================================
// Database Connection
// ============================================================================

async function connectDB() {
  try {
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB');
    
    // Display DB name for verification
    const dbName = mongoose.connection.db.databaseName;
    console.log(`   Database: ${dbName}`);
    console.log('');
  } catch (error) {
    console.error('❌ Failed to connect to MongoDB:', error.message);
    process.exit(1);
  }
}

// ============================================================================
// Find Related Records
// ============================================================================

async function findRelatedRecords(phone) {
  console.log('🔍 Searching for records related to phone:', phone);
  console.log('');
  
  const results = {
    users: [],
    sessions: [],
    conversations: [],
    conversationMessages: [],
    messages: [],
    partRequests: [],
  };
  
  // Find User by phone
  results.users = await User.find({ phone }).lean();
  console.log(`   Users: ${results.users.length} found`);
  
  const userIds = results.users.map(u => u._id);
  
  // Find Sessions by phone or userId
  results.sessions = await Session.find({
    $or: [
      { phone },
      { userId: { $in: userIds } }
    ]
  }).lean();
  console.log(`   Sessions: ${results.sessions.length} found`);
  
  const sessionIds = results.sessions.map(s => s._id);
  
  // Find Conversations by phone or userId
  results.conversations = await Conversation.find({
    $or: [
      { phone },
      { userId: { $in: userIds } }
    ]
  }).lean();
  console.log(`   Conversations: ${results.conversations.length} found`);
  
  const conversationIds = results.conversations.map(c => c._id);
  
  // Find ConversationMessages by conversationId
  results.conversationMessages = await ConversationMessage.find({
    conversationId: { $in: conversationIds }
  }).lean();
  console.log(`   ConversationMessages: ${results.conversationMessages.length} found`);
  
  // Find Messages by sessionId or phone
  results.messages = await Message.find({
    $or: [
      { sessionId: { $in: sessionIds } },
      { phone }
    ]
  }).lean();
  console.log(`   Messages: ${results.messages.length} found`);
  
  // Find PartRequests by sessionId or phone
  results.partRequests = await PartRequest.find({
    $or: [
      { sessionId: { $in: sessionIds } },
      { phone }
    ]
  }).lean();
  console.log(`   PartRequests: ${results.partRequests.length} found`);
  
  console.log('');
  return results;
}

// ============================================================================
// Print Deletion Banner
// ============================================================================

function printDeletionBanner(phone, results) {
  const totalRecords = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);
  
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════════╗');
  console.log('║                    ⚠️  DELETION PREVIEW  ⚠️                       ║');
  console.log('╚══════════════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`Phone Number: ${phone}`);
  console.log(`Total Records to Delete: ${totalRecords}`);
  console.log('');
  console.log('Records by Collection:');
  console.log(`  • Users:               ${results.users.length}`);
  console.log(`  • Sessions:            ${results.sessions.length}`);
  console.log(`  • Conversations:       ${results.conversations.length}`);
  console.log(`  • ConversationMessages:${results.conversationMessages.length}`);
  console.log(`  • Messages:            ${results.messages.length}`);
  console.log(`  • PartRequests:        ${results.partRequests.length}`);
  console.log('');
  console.log('─────────────────────────────────────────────────────────────────');
  
  if (totalRecords === 0) {
    console.log('');
    console.log('ℹ️  No records found for this phone number.');
    console.log('');
    return false;
  }
  
  // Show sample data for verification
  if (results.users.length > 0) {
    console.log('');
    console.log('User Details:');
    results.users.forEach(user => {
      console.log(`  • ID: ${user._id}`);
      console.log(`    Phone: ${user.phone}`);
      console.log(`    Created: ${user.createdAt || 'N/A'}`);
    });
  }
  
  if (results.conversations.length > 0) {
    console.log('');
    console.log('Conversation Details:');
    results.conversations.forEach(conv => {
      console.log(`  • ID: ${conv._id}`);
      console.log(`    Status: ${conv.status}`);
      console.log(`    Workflow: ${conv.workflowStatus || 'N/A'}`);
      console.log(`    Created: ${conv.createdAt}`);
    });
  }
  
  console.log('');
  console.log('─────────────────────────────────────────────────────────────────');
  console.log('');
  
  return true;
}

// ============================================================================
// Delete Records
// ============================================================================

async function deleteRecords(phone, results) {
  console.log('🗑️  Starting deletion...');
  console.log('');
  
  const deleted = {
    users: 0,
    sessions: 0,
    conversations: 0,
    conversationMessages: 0,
    messages: 0,
    partRequests: 0,
  };
  
  // Delete in reverse dependency order (children first, parents last)
  
  // 1. Delete ConversationMessages (depends on Conversation)
  if (results.conversationMessages.length > 0) {
    const conversationIds = results.conversations.map(c => c._id);
    const result = await ConversationMessage.deleteMany({
      conversationId: { $in: conversationIds }
    });
    deleted.conversationMessages = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.conversationMessages} ConversationMessages`);
  }
  
  // 2. Delete Messages (depends on Session)
  if (results.messages.length > 0) {
    const sessionIds = results.sessions.map(s => s._id);
    const result = await Message.deleteMany({
      $or: [
        { sessionId: { $in: sessionIds } },
        { phone }
      ]
    });
    deleted.messages = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.messages} Messages`);
  }
  
  // 3. Delete PartRequests (depends on Session)
  if (results.partRequests.length > 0) {
    const sessionIds = results.sessions.map(s => s._id);
    const result = await PartRequest.deleteMany({
      $or: [
        { sessionId: { $in: sessionIds } },
        { phone }
      ]
    });
    deleted.partRequests = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.partRequests} PartRequests`);
  }
  
  // 4. Delete Conversations (depends on User)
  if (results.conversations.length > 0) {
    const userIds = results.users.map(u => u._id);
    const result = await Conversation.deleteMany({
      $or: [
        { phone },
        { userId: { $in: userIds } }
      ]
    });
    deleted.conversations = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.conversations} Conversations`);
  }
  
  // 5. Delete Sessions (depends on User)
  if (results.sessions.length > 0) {
    const userIds = results.users.map(u => u._id);
    const result = await Session.deleteMany({
      $or: [
        { phone },
        { userId: { $in: userIds } }
      ]
    });
    deleted.sessions = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.sessions} Sessions`);
  }
  
  // 6. Delete Users (root entity)
  if (results.users.length > 0) {
    const result = await User.deleteMany({ phone });
    deleted.users = result.deletedCount;
    console.log(`   ✓ Deleted ${deleted.users} Users`);
  }
  
  console.log('');
  return deleted;
}

// ============================================================================
// Main Execution
// ============================================================================

async function main() {
  try {
    // Connect to database
    await connectDB();
    
    // Find all related records
    const results = await findRelatedRecords(normalizedPhone);
    
    // Print deletion banner
    const hasRecords = printDeletionBanner(normalizedPhone, results);
    
    if (!hasRecords) {
      console.log('✅ Nothing to delete. Exiting.');
      await mongoose.disconnect();
      process.exit(0);
    }
    
    // Check for --confirm flag
    if (!confirmFlag) {
      console.log('❌ DELETION ABORTED: Missing --confirm flag');
      console.log('');
      console.log('   This is a dry run. No records were deleted.');
      console.log('');
      console.log('   To actually delete these records, run:');
      console.log(`   node scripts/cleanup-dev-phone.js ${phone} --confirm`);
      console.log('');
      await mongoose.disconnect();
      process.exit(0);
    }
    
    // Delete records
    const deleted = await deleteRecords(normalizedPhone, results);
    
    // Print summary
    const totalDeleted = Object.values(deleted).reduce((sum, count) => sum + count, 0);
    
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════╗');
    console.log('║                    ✅ DELETION COMPLETE                          ║');
    console.log('╚══════════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`Phone Number: ${normalizedPhone}`);
    console.log(`Total Records Deleted: ${totalDeleted}`);
    console.log('');
    console.log('Deleted by Collection:');
    console.log(`  • Users:               ${deleted.users}`);
    console.log(`  • Sessions:            ${deleted.sessions}`);
    console.log(`  • Conversations:       ${deleted.conversations}`);
    console.log(`  • ConversationMessages:${deleted.conversationMessages}`);
    console.log(`  • Messages:            ${deleted.messages}`);
    console.log(`  • PartRequests:        ${deleted.partRequests}`);
    console.log('');
    console.log('✅ The phone number has been completely removed from DEV database.');
    console.log('   Fresh conversations can now be created for this number.');
    console.log('');
    
    // Disconnect
    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');
    console.log('');
    
  } catch (error) {
    console.error('');
    console.error('❌ Error during cleanup:', error);
    console.error('');
    await mongoose.disconnect();
    process.exit(1);
  }
}

// Run the script
main();

