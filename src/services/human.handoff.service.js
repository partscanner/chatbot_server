/**
 * Human Handoff Service
 * 
 * Handles conversation creation and message routing when user is in human mode.
 * Used by the Studio webhook when user.mode === 'human'.
 */

import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import User from '../models/User.js';
import { emitConversationNew, emitConversationUpdated, emitMessageNew } from './socket.service.js';
import { shortId } from '../utils/requestId.js';

/**
 * Create or update conversation and message when handoff occurs
 * Called when bot decides to handoff to human agent
 * 
 * @param {object} user - User document
 * @param {string} messageBody - The message that triggered handoff
 * @param {string} handoffMessage - Summary for agent (from bot)
 * @param {string} requestId - Request correlation ID (optional)
 * @returns {Promise<{conversation, message}>}
 */
export async function createHandoffConversation(user, messageBody, handoffMessage, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  
  try {
    console.log(`[HumanHandoff][rid:${rid}] Creating handoff conversation for user: ${user.phone}`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Part description (will be stored as partDescription): "${messageBody}"`);

    // Set user to human mode
    user.mode = 'human';
    await user.save();

    // Check if open conversation already exists
    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    const now = new Date();

    if (!conversation) {
      // Create new conversation
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        workflowStatus: 'new', // New handoff starts as 'new'
        lastMessageAt: now,
        lastInboundAt: now, // Track when customer last messaged
        lastMessagePreview: messageBody.substring(0, 100),
        lastMessageDirection: 'inbound', // First message is from customer
        unreadCount: 1, // One unread message from customer
        plate: user.lastPlate,
        vehicle: user.lastVehicle,
        partDescription: messageBody // The part request text
      });

      console.log(`[HumanHandoff][rid:${rid}] ✅ New conversation created: ${conversation._id}`);
      console.log(`[HumanHandoff][rid:${rid}] 📊 Set workflowStatus='new', lastMessageDirection='inbound', unreadCount=1`);

      // Emit Socket.IO event for new conversation
      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
    } else {
      // Update existing conversation with inbound message
      conversation.lastMessageAt = now;
      conversation.lastInboundAt = now; // Track when customer last messaged
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.lastMessageDirection = 'inbound'; // Message is from customer
      conversation.unreadCount += 1; // Increment unread count for agent
      
      // If conversation was marked as 'no_answer', customer came back - move to 'in_progress'
      if (conversation.workflowStatus === 'no_answer') {
        conversation.workflowStatus = 'in_progress';
        console.log(`[HumanHandoff] 📊 Customer returned after no-answer, setting workflowStatus='in_progress'`);
      }
      
      // Update context if available
      if (user.lastPlate) conversation.plate = user.lastPlate;
      if (user.lastVehicle) conversation.vehicle = user.lastVehicle;
      
      await conversation.save();

      console.log(`[HumanHandoff][rid:${rid}] Updated existing conversation: ${conversation._id}`);
      console.log(`[HumanHandoff][rid:${rid}] 📊 Set lastMessageDirection='inbound', unreadCount=${conversation.unreadCount}, workflowStatus=${conversation.workflowStatus}`);

      // Emit Socket.IO event for updated conversation
      emitConversationUpdated(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
    }

    // Create message record
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff][rid:${rid}] Message created: ${message._id}`);

    // Emit Socket.IO event for new message
    emitMessageNew(
      conversation._id.toString(),
      await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .lean(),
      requestId
    );

    return { conversation, message };

  } catch (error) {
    console.error(`[HumanHandoff][rid:${rid}] Error creating handoff conversation:`, error);
    throw error;
  }
}

/**
 * Handle incoming message when user is in human mode
 * Routes message to conversation, does NOT call bot
 * 
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @param {string} requestId - Request correlation ID (optional)
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleHumanModeMessage(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  
  try {
    console.log(`[HumanHandoff][rid:${rid}] Handling message in human mode for user: ${user.phone}`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Incoming message text: "${messageBody}"`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Message length: ${messageBody ? messageBody.length : 0} characters`);

    const now = new Date();

    // Find or create open conversation
    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    if (!conversation) {
      // Shouldn't happen, but create one if missing
      console.log(`[HumanHandoff][rid:${rid}] No open conversation found, creating one`);
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        workflowStatus: 'new', // New conversation starts as 'new'
        lastMessageAt: now,
        lastInboundAt: now, // Track when customer last messaged
        lastMessagePreview: messageBody.substring(0, 100),
        lastMessageDirection: 'inbound', // Message from customer
        unreadCount: 1,
        plate: user.lastPlate,
        vehicle: user.lastVehicle
      });

      console.log(`[HumanHandoff][rid:${rid}] 📊 Set workflowStatus='new', lastMessageDirection='inbound', unreadCount=1`);

      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
    } else {
      // Update existing conversation with new inbound message
      conversation.lastMessageAt = now;
      conversation.lastInboundAt = now; // Track when customer last messaged
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.lastMessageDirection = 'inbound'; // Message is from customer
      conversation.unreadCount += 1; // Increment for each customer message
      
      // If conversation was marked as 'no_answer', customer came back - move to 'in_progress'
      if (conversation.workflowStatus === 'no_answer') {
        conversation.workflowStatus = 'in_progress';
        console.log(`[HumanHandoff] 📊 Customer returned after no-answer, setting workflowStatus='in_progress'`);
      }
      
      await conversation.save();

      console.log(`[HumanHandoff][rid:${rid}] 📊 Updated: lastMessageDirection='inbound', unreadCount=${conversation.unreadCount}, workflowStatus=${conversation.workflowStatus}`);

      emitConversationUpdated(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
    }

    // Create message record with the ACTUAL incoming text from Twilio
    console.log(`[HumanHandoff][rid:${rid}] 💾 Creating message with text: "${messageBody}"`);
    
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff][rid:${rid}] ✅ Message saved with ID: ${message._id}, text: "${message.text}"`);

    // Emit Socket.IO event for new message
    emitMessageNew(
      conversation._id.toString(),
      await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .lean(),
      requestId
    );

    // Return neutral response for Studio
    // IMPORTANT: handoff is FALSE because the handoff already happened
    // We don't want Studio to think this is a NEW handoff and resend summary messages
    console.log(`[HumanHandoff][rid:${rid}] Returning empty response to Studio (agent will reply via dashboard)`);
    
    return {
      reply: '', // Empty reply - agent will respond via dashboard
      handoff: false, // NOT a new handoff - user is already in human mode
      handoff_message: null // No summary needed - conversation already exists
    };

  } catch (error) {
    console.error(`[HumanHandoff][rid:${rid}] Error handling human mode message:`, error);
    
    // Return safe fallback - NOT a new handoff
    return {
      reply: 'תודה על הודעתך. נציג שירות יחזור אליך בהקדם.',
      handoff: false, // NOT a new handoff - user already in human mode
      handoff_message: null
    };
  }
}

export default {
  createHandoffConversation,
  handleHumanModeMessage
};

