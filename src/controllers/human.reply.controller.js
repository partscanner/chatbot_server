import { sendRawTextMessage } from '../services/human.reply.service.js';
import Session from '../models/Session.js';
import Message from '../models/Message.js';
import PartRequest from '../models/PartRequest.js';
import User from '../models/User.js';

export async function sendHumanReply(req, res) {
  try {
    const { to, message } = req.body;

    if (!to || !message) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Missing required fields: to, message'
      });
    }

    const normalizedPhone = to.replace('whatsapp:', '').replace('+', '');
    
    console.log(`🤝 Human agent sending reply to ${normalizedPhone}`);
    console.log(`📤 Message: ${message.substring(0, 100)}${message.length > 100 ? '...' : ''}`);

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      console.warn(`⚠️  User not found for phone: ${normalizedPhone}`);
      return res.status(404).json({
        error: 'Not Found',
        message: 'User not found'
      });
    }

    const session = await Session.findActiveByUser(user._id);
    if (!session) {
      console.warn(`⚠️  No active session for user: ${normalizedPhone}`);
      return res.status(404).json({
        error: 'Not Found',
        message: 'No active session found for this user'
      });
    }

    // Bypasses i18n system for human replies
    const result = await sendRawTextMessage(normalizedPhone, message);
    
    if (!result.success) {
      console.error(`❌ Failed to send human reply: ${result.error}`);
      return res.status(500).json({
        error: 'Message Send Failed',
        message: result.error
      });
    }

    await Message.create({
      session: session._id,
      direction: 'outbound',
      type: 'text',
      body: message,
      whatsappMessageId: result.messageId,
      to: normalizedPhone,
      sentByHuman: true
    });

    const partRequest = await PartRequest.findOne({
      session: session._id,
      status: { $in: ['pending', 'in_progress'] }
    }).sort({ createdAt: -1 });

    if (partRequest) {
      partRequest.lastSupportMessageAt = new Date();
      partRequest.hasUnreadAfterBot = false;
      await partRequest.save();
      console.log(`✅ Updated PartRequest ${partRequest._id} with support reply`);
    }

    session.lastInteractionAt = new Date();
    await session.save();

    console.log(`✅ Human reply sent successfully to ${normalizedPhone}`);

    return res.status(200).json({
      success: true,
      messageId: result.messageId,
      to: normalizedPhone,
      message: 'Reply sent successfully'
    });

  } catch (error) {
    console.error('❌ Error in sendHumanReply:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message
    });
  }
}

export async function getConversationHistory(req, res) {
  try {
    const phone = req.params.phone.replace('whatsapp:', '').replace('+', '');
    
    const user = await User.findOne({ phone });
    if (!user) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'User not found'
      });
    }

    const session = await Session.findActiveByUser(user._id);
    if (!session) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'No active session'
      });
    }

    const messages = await Message.find({ session: session._id })
      .sort({ createdAt: 1 })
      .limit(100);

    const partRequest = await PartRequest.findOne({
      session: session._id,
      status: { $in: ['pending', 'in_progress'] }
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      user: {
        phone: user.phone,
        language: user.language
      },
      session: {
        id: session._id,
        state: session.state,
        mode: session.mode,
        vehicle: {
          plate: session.licensePlate,
          make: session.vehicleMake,
          model: session.vehicleModel
        }
      },
      partRequest: partRequest ? {
        id: partRequest._id,
        description: partRequest.partDescription,
        status: partRequest.status,
        hasUnread: partRequest.hasUnreadAfterBot
      } : null,
      messages: messages.map(msg => ({
        id: msg._id,
        direction: msg.direction,
        body: msg.body,
        timestamp: msg.createdAt,
        sentByHuman: msg.sentByHuman || false
      }))
    });

  } catch (error) {
    console.error('❌ Error in getConversationHistory:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message
    });
  }
}

export default {
  sendHumanReply,
  getConversationHistory
};
