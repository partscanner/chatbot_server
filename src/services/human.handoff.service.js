import Conversation from '../models/Conversation.js';
import ConversationMessage from '../models/ConversationMessage.js';
import User from '../models/User.js';
import { emitConversationNew, emitConversationUpdated, emitMessageNew } from './socket.service.js';
import { shortId } from '../utils/requestId.js';
import { notifyNewConversation } from './notification.service.js';

export async function createHandoffConversation(user, messageBody, handoffMessage, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  
  try {
    console.log(`[HumanHandoff][rid:${rid}] Creating handoff conversation for user: ${user.phone}`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Part description (will be stored as partDescription): "${messageBody}"`);

    user.mode = 'human';
    await user.save();

    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    const now = new Date();

    if (!conversation) {
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        workflowStatus: 'new',
        lastMessageAt: now,
        lastInboundAt: now,
        lastMessagePreview: messageBody.substring(0, 100),
        lastMessageDirection: 'inbound',
        unreadCount: 1,
        plate: user.lastPlate,
        vehicle: user.lastVehicle,
        partDescription: messageBody
      });

      console.log(`[HumanHandoff][rid:${rid}] ✅ New conversation created: ${conversation._id}`);
      console.log(`[HumanHandoff][rid:${rid}] 📊 Set workflowStatus='new', lastMessageDirection='inbound', unreadCount=1`);

      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
      
      // Send email notification (non-blocking)
      notifyNewConversation(conversation, user).catch(error => {
        console.error(`[HumanHandoff][rid:${rid}] ⚠️  Notification failed (non-blocking): ${error.message}`);
      });
    } else {
      conversation.lastMessageAt = now;
      conversation.lastInboundAt = now;
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.lastMessageDirection = 'inbound';
      conversation.unreadCount += 1;
      
      // Customer returned after no-answer, transition to in_progress
      if (conversation.workflowStatus === 'no_answer') {
        conversation.workflowStatus = 'in_progress';
        console.log(`[HumanHandoff] 📊 Customer returned after no-answer, setting workflowStatus='in_progress'`);
      }
      
      if (user.lastPlate) conversation.plate = user.lastPlate;
      if (user.lastVehicle) conversation.vehicle = user.lastVehicle;
      
      await conversation.save();

      console.log(`[HumanHandoff][rid:${rid}] Updated existing conversation: ${conversation._id}`);
      console.log(`[HumanHandoff][rid:${rid}] 📊 Set lastMessageDirection='inbound', unreadCount=${conversation.unreadCount}, workflowStatus=${conversation.workflowStatus}`);

      emitConversationUpdated(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
    }

    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff][rid:${rid}] Message created: ${message._id}`);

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

export async function handleHumanModeMessage(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  
  try {
    console.log(`[HumanHandoff][rid:${rid}] Handling message in human mode for user: ${user.phone}`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Incoming message text: "${messageBody}"`);
    console.log(`[HumanHandoff][rid:${rid}] 💬 Message length: ${messageBody ? messageBody.length : 0} characters`);

    const now = new Date();

    let conversation = await Conversation.findOne({
      userId: user._id,
      status: 'open'
    });

    if (!conversation) {
      console.log(`[HumanHandoff][rid:${rid}] No open conversation found, creating one`);
      conversation = await Conversation.create({
        userId: user._id,
        userPhone: user.phone,
        status: 'open',
        workflowStatus: 'new',
        lastMessageAt: now,
        lastInboundAt: now,
        lastMessagePreview: messageBody.substring(0, 100),
        lastMessageDirection: 'inbound',
        unreadCount: 1,
        plate: user.lastPlate,
        vehicle: user.lastVehicle
      });

      console.log(`[HumanHandoff][rid:${rid}] 📊 Set workflowStatus='new', lastMessageDirection='inbound', unreadCount=1`);

      emitConversationNew(await Conversation.findById(conversation._id)
        .populate('userId', 'phone language')
        .populate('assignedAgent', '_id name email role')
        .lean(), requestId);
      
      // Send email notification (non-blocking)
      notifyNewConversation(conversation, user).catch(error => {
        console.error(`[HumanHandoff][rid:${rid}] ⚠️  Notification failed (non-blocking): ${error.message}`);
      });
    } else {
      conversation.lastMessageAt = now;
      conversation.lastInboundAt = now;
      conversation.lastMessagePreview = messageBody.substring(0, 100);
      conversation.lastMessageDirection = 'inbound';
      conversation.unreadCount += 1;
      
      // Customer returned after no-answer, transition to in_progress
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

    console.log(`[HumanHandoff][rid:${rid}] 💾 Creating message with text: "${messageBody}"`);
    
    const message = await ConversationMessage.create({
      conversationId: conversation._id,
      direction: 'inbound',
      text: messageBody,
      userId: user._id
    });

    console.log(`[HumanHandoff][rid:${rid}] ✅ Message saved with ID: ${message._id}, text: "${message.text}"`);

    emitMessageNew(
      conversation._id.toString(),
      await ConversationMessage.findById(message._id)
        .populate('userId', 'phone')
        .lean(),
      requestId
    );

    // handoff=false: user already in human mode, not a new handoff
    console.log(`[HumanHandoff][rid:${rid}] Returning empty response to Studio (agent will reply via dashboard)`);
    
    return {
      reply: '',
      handoff: false,
      handoff_message: null
    };

  } catch (error) {
    console.error(`[HumanHandoff][rid:${rid}] Error handling human mode message:`, error);
    
    return {
      reply: 'תודה על הודעתך. נציג שירות יחזור אליך בהקדם.',
      handoff: false,
      handoff_message: null
    };
  }
}

export default {
  createHandoffConversation,
  handleHumanModeMessage
};
