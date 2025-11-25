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

/**
 * Create or update conversation and message when handoff occurs
 * Called when bot decides to handoff to human agent
 * 
 * @param {object} user - User document
 * @param {string} messageBody - The message that triggered handoff
 * @param {string} handoffMessage - Summary for agent (from bot)
 * @returns {Promise<{conversation, message}>}
 */
export async function createHandoffConversation(user, messageBody, handoffMessage) {
  try {
    console.log(`[HumanHandoff] Creating handoff conversation for user: ${user.phone}`);

    // Set user to human mode
    user.mode = 'human';
    await user.save();

    // Check if open conversation already exists
    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    if (!conversation) {
      // Create new conversation
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        lastMessageAt: new Date(),
        lastMessagePreview: messageBody.substring(0, 100),
        unreadCount: 1,
        plate: user.lastPlate,
        vehicle: user.lastVehicle,
        partDescription: messageBody // The part request text
      });

      console.log(`[HumanHandoff] ✅ New conversation created: ${conversation._id}`);

      // Emit Socket.IO event for new conversation
      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .lean());
    } else {
      // Update existing conversation
      conversation.lastMessageAt = new Date();
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.unreadCount += 1;
      
      // Update context if available
      if (user.lastPlate) conversation.plate = user.lastPlate;
      if (user.lastVehicle) conversation.vehicle = user.lastVehicle;
      
      await conversation.save();

      console.log(`[HumanHandoff] Updated existing conversation: ${conversation._id}`);

      // Emit Socket.IO event for updated conversation
      emitConversationUpdated(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .lean());
    }

    // Create message record
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff] Message created: ${message._id}`);

    // Emit Socket.IO event for new message
    emitMessageNew(
      conversation._id.toString(),
      await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .lean()
    );

    return { conversation, message };

  } catch (error) {
    console.error('[HumanHandoff] Error creating handoff conversation:', error);
    throw error;
  }
}

/**
 * Handle incoming message when user is in human mode
 * Routes message to conversation, does NOT call bot
 * 
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleHumanModeMessage(user, messageBody) {
  try {
    console.log(`[HumanHandoff] Handling message in human mode for user: ${user.phone}`);

    // Find or create open conversation
    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    if (!conversation) {
      // Shouldn't happen, but create one if missing
      console.log(`[HumanHandoff] No open conversation found, creating one`);
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        lastMessageAt: new Date(),
        lastMessagePreview: messageBody.substring(0, 100),
        unreadCount: 1,
        plate: user.lastPlate,
        vehicle: user.lastVehicle
      });

      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .lean());
    } else {
      // Update existing conversation
      conversation.lastMessageAt = new Date();
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.unreadCount += 1;
      await conversation.save();

      emitConversationUpdated(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .lean());
    }

    // Create message record
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff] ✅ Message saved, conversation updated`);

    // Emit Socket.IO event for new message
    emitMessageNew(
      conversation._id.toString(),
      await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .lean()
    );

    // Return neutral response for Studio (don't send message, agent will reply)
    return {
      reply: '', // Empty reply - agent will respond
      handoff: true, // Keep handoff flag true
      handoff_message: null
    };

  } catch (error) {
    console.error('[HumanHandoff] Error handling human mode message:', error);
    
    // Return safe fallback
    return {
      reply: 'תודה על הודעתך. נציג שירות יחזור אליך בהקדם.',
      handoff: true,
      handoff_message: null
    };
  }
}

export default {
  createHandoffConversation,
  handleHumanModeMessage
};

