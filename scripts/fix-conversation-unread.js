/**
 * Migration Script: Fix Conversation Unread Count and Last Message Direction
 * 
 * This script repairs conversations that have:
 * - undefined or null lastMessageDirection
 * - incorrect unreadCount values
 * 
 * Run with: node scripts/fix-conversation-unread.js
 */

import dotenv from 'dotenv';
import { connectToMongoDB } from '../src/db/mongo.js';
import Conversation from '../src/models/Conversation.js';
import ConversationMessage from '../src/models/ConversationMessage.js';

dotenv.config();

/**
 * Fix a single conversation's unread count and last message direction
 */
async function fixConversation(conversation) {
  console.log(`\n📝 Processing conversation: ${conversation._id}`);
  console.log(`   Customer: ${conversation.userPhone}`);
  console.log(`   Status: ${conversation.status}`);
  console.log(`   Current unreadCount: ${conversation.unreadCount}`);
  console.log(`   Current lastMessageDirection: ${conversation.lastMessageDirection}`);

  // Get all messages for this conversation, sorted by creation time
  const messages = await ConversationMessage.find({
    conversationId: conversation._id
  }).sort({ createdAt: 1 }).lean();

  if (messages.length === 0) {
    console.log(`   ⚠️  No messages found, skipping`);
    return { fixed: false, reason: 'no_messages' };
  }

  // Get the last message
  const lastMessage = messages[messages.length - 1];
  const correctLastMessageDirection = lastMessage.direction;

  console.log(`   Last message: "${lastMessage.text.substring(0, 50)}..." (${lastMessage.direction})`);

  // Calculate correct unread count
  // Count inbound messages since the last outbound message
  let correctUnreadCount = 0;
  
  // Find the index of the last outbound message
  let lastOutboundIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].direction === 'outbound') {
      lastOutboundIndex = i;
      break;
    }
  }

  if (lastOutboundIndex === -1) {
    // No outbound messages, count all inbound
    correctUnreadCount = messages.filter(m => m.direction === 'inbound').length;
  } else {
    // Count inbound messages after the last outbound
    for (let i = lastOutboundIndex + 1; i < messages.length; i++) {
      if (messages[i].direction === 'inbound') {
        correctUnreadCount++;
      }
    }
  }

  console.log(`   Calculated correct unreadCount: ${correctUnreadCount}`);
  console.log(`   Calculated correct lastMessageDirection: ${correctLastMessageDirection}`);

  // Check if update is needed
  const needsUpdate = 
    conversation.lastMessageDirection !== correctLastMessageDirection ||
    conversation.unreadCount !== correctUnreadCount;

  if (!needsUpdate) {
    console.log(`   ✅ Already correct, no update needed`);
    return { fixed: false, reason: 'already_correct' };
  }

  // Update the conversation
  conversation.lastMessageDirection = correctLastMessageDirection;
  conversation.unreadCount = correctUnreadCount;
  await conversation.save();

  console.log(`   ✅ FIXED: Updated lastMessageDirection='${correctLastMessageDirection}', unreadCount=${correctUnreadCount}`);
  return { fixed: true };
}

/**
 * Main migration function
 */
async function runMigration() {
  console.log('🚀 Starting Conversation Unread Count Migration\n');
  console.log('This script will:');
  console.log('  1. Find conversations with undefined/null lastMessageDirection');
  console.log('  2. Recalculate correct unreadCount for all conversations');
  console.log('  3. Update conversations with correct values\n');

  try {
    // Connect to MongoDB
    await connectToMongoDB();

    // Find all conversations (both open and closed)
    const conversations = await Conversation.find({})
      .sort({ createdAt: -1 })
      .lean();

    console.log(`📊 Found ${conversations.length} total conversations\n`);

    const stats = {
      total: conversations.length,
      fixed: 0,
      alreadyCorrect: 0,
      noMessages: 0,
      errors: 0
    };

    // Process each conversation
    for (const conv of conversations) {
      try {
        // Re-fetch as a mutable document
        const conversation = await Conversation.findById(conv._id);
        
        const result = await fixConversation(conversation);
        
        if (result.fixed) {
          stats.fixed++;
        } else if (result.reason === 'no_messages') {
          stats.noMessages++;
        } else if (result.reason === 'already_correct') {
          stats.alreadyCorrect++;
        }
      } catch (error) {
        console.error(`   ❌ Error processing conversation ${conv._id}:`, error.message);
        stats.errors++;
      }
    }

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 Migration Summary:');
    console.log('='.repeat(60));
    console.log(`Total conversations:       ${stats.total}`);
    console.log(`✅ Fixed:                  ${stats.fixed}`);
    console.log(`✓  Already correct:        ${stats.alreadyCorrect}`);
    console.log(`⚠️  No messages:           ${stats.noMessages}`);
    console.log(`❌ Errors:                 ${stats.errors}`);
    console.log('='.repeat(60));

    console.log('\n✅ Migration complete!');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ Migration failed:', error);
    process.exit(1);
  }
}

// Run migration
runMigration();

