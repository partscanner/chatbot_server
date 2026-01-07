import User from '../models/User.js';
import Session from '../models/Session.js';
import Message from '../models/Message.js';
import PartRequest from '../models/PartRequest.js';
import config from '../config/env.js';
import { 
  STATE_AWAITING_PLATE, 
  STATE_AWAITING_VEHICLE_CHOICE, 
  STATE_AWAITING_PART, 
  STATE_COMPLETED, 
  SESSION_TTL_MINUTES 
} from './conversation.states.js';
import { isValidIsraeliPlate } from '../utils/licensePlate.js';
import messagingProvider from '../config/whatsapp.js';
import { getMessage } from '../i18n/index.js';
import { getVehicleInfo as fetchVehicleByPlate } from './vehicle.service.js';
import { notifyNewPartRequest } from './notification.service.js';

/**
 * Default messenger implementation that uses the real messaging provider.
 * This sends actual WhatsApp messages via Meta or Twilio.
 * 
 * Used by the standard webhook flow (/whatsapp/webhook).
 */
export const defaultMessenger = {
  async sendText({ to, messageKey, params, language }) {
    return messagingProvider.sendTextMessage(to, messageKey, params, language);
  },
  
  async sendVehicleChoice({ to, language, detailsBlock }) {
    return messagingProvider.sendVehicleChoiceMessage({ 
      to, 
      lang: language, 
      detailsBlock 
    });
  }
};

/**
 * Checks if a text message is likely a license plate (7-8 digits only).
 * @param {string} text - The message text
 * @returns {boolean} True if the text contains only 7-8 digits
 */
function isLikelyLicensePlate(text) {
  if (!text || typeof text !== 'string') {
    return false;
  }
  
  const digits = text.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 8;
}

/**
 * Detects the language from a text message.
 * @param {string} text - The message text
 * @returns {'he'|'en'} Detected language ('he' for Hebrew, 'en' for English)
 */
function detectLanguage(text) {
  if (!text || typeof text !== 'string') {
    return 'he'; // Default to Hebrew
  }
  
  // Check for Hebrew characters (Unicode range \u0590-\u05FF)
  const hebrewRegex = /[\u0590-\u05FF]/;
  if (hebrewRegex.test(text)) {
    return 'he';
  }
  
  // Check for Latin letters (a-z, A-Z)
  const latinRegex = /[a-zA-Z]/;
  if (latinRegex.test(text)) {
    return 'en';
  }
  
  // Default to Hebrew if only digits, emojis, etc.
  return 'he';
}

/**
 * Builds a formatted vehicle details block without empty lines.
 * Only includes fields that have actual values.
 * 
 * @param {object} vehicleData - Vehicle data
 * @returns {string} Formatted details block
 */
function buildVehicleDetailsBlock(vehicleData) {
  const { plate, make, model, year, color } = vehicleData || {};
  const lines = [];

  if (make || model) {
    const vehicleName = [make, model].filter(Boolean).join(' ');
    lines.push(`🚗 ${vehicleName}`);
  }

  if (year) {
    lines.push(`📅 ${year}`);
  }

  if (color) {
    lines.push(`🎨 ${color}`);
  }

  if (plate) {
    lines.push(`📛 ${plate}`);
  }

  return lines.join('\n');
}

async function saveInboundMessage(session, from, text, whatsappMessageId, rawPayload) {
  try {
    const message = await Message.create({
      session: session._id,
      direction: 'inbound',
      type: 'text',
      body: text,
      whatsappMessageId,
      from,
      rawPayload: rawPayload ? {
        messageId: rawPayload.messageId,
        timestamp: rawPayload.timestamp,
        type: rawPayload.type
      } : null
    });
    
    return message;
  } catch (error) {
    console.error('❌ Error saving inbound message:', error);
    throw error;
  }
}

async function saveOutboundMessage(session, to, messageKey, messageText, whatsappMessageId) {
  try {
    const message = await Message.create({
      session: session._id,
      direction: 'outbound',
      type: 'text',
      body: messageText,
      whatsappMessageId,
      to
    });
    
    return message;
  } catch (error) {
    console.error('❌ Error saving outbound message:', error);
  }
}

async function sendAndSaveMessage(session, recipientPhone, messageKey, params, language, messenger = defaultMessenger) {
  const messageText = getMessage(language, messageKey, params);
  const result = await messenger.sendText({
    to: recipientPhone,
    messageKey,
    params,
    language
  });
  
  await saveOutboundMessage(
    session,
    recipientPhone,
    messageKey,
    messageText,
    result.messageId
  );
  
  return result;
}

function isSessionExpired(session) {
  const now = new Date();
  const lastInteraction = new Date(session.lastInteractionAt);
  const diffMinutes = (now - lastInteraction) / (1000 * 60);
  
  return diffMinutes > SESSION_TTL_MINUTES;
}

async function getOrCreateSession(user) {
  let session = await Session.findActiveByUser(user._id);
  
  if (session && isSessionExpired(session)) {
    console.log(`⏰ Session expired for user ${user.phone}, closing and creating new session`);
    session.markClosed('expired');
    await session.save();
    session = null;
  }
  
  if (!session) {
    console.log(`📝 Creating new session for user ${user.phone}`);
    
    // Check if user has saved vehicles
    const hasLastVehicle = user.lastUsedVehiclePlate && 
                          user.vehicles && 
                          user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);
    
    let initialState = STATE_AWAITING_PLATE;
    
    if (hasLastVehicle) {
      console.log(`🚗 User has saved vehicle ${user.lastUsedVehiclePlate}, starting in AWAITING_VEHICLE_CHOICE`);
      initialState = STATE_AWAITING_VEHICLE_CHOICE;
    } else {
      console.log(`📝 No saved vehicles, starting in AWAITING_PLATE`);
    }
    
    session = await Session.create({
      user: user._id,
      state: initialState,
      status: 'active'
    });
  }
  
  return session;
}

async function handleAwaitingPlateState(session, user, text, from, messenger = defaultMessenger) {
  const validation = isValidIsraeliPlate(text);
  
  if (!validation.valid) {
    console.log(`❌ Invalid plate received: ${text}`);
    await sendAndSaveMessage(session, from, 'invalidPlate', {}, session.language, messenger);
    
    return {
      stateChanged: false,
      action: 'invalid_plate'
    };
  }
  
  console.log(`✅ Valid plate received: ${validation.normalized}`);
  
  await sendAndSaveMessage(session, from, 'checkingVehicle', {}, session.language, messenger);
  
  const vehicleResult = await fetchVehicleByPlate(validation.normalized);
  
  console.log(`🚗 Vehicle lookup result`, { 
    userId: user._id, 
    sessionId: session._id, 
    found: vehicleResult.found, 
    plate: validation.normalized 
  });
  
  if (!vehicleResult.found) {
    console.log(`❌ Vehicle not found in government database: ${validation.normalized}`);
    await sendAndSaveMessage(session, from, 'vehicleNotFound', {}, session.language, messenger);
    
    return {
      stateChanged: false,
      action: 'vehicle_not_found',
      plate: validation.normalized
    };
  }
  
  console.log(`✅ Vehicle found: ${vehicleResult.data.make} ${vehicleResult.data.model}`);
  
  session.licensePlate = validation.normalized;
  session.vehicleMake = vehicleResult.data.make || null;
  session.vehicleModel = vehicleResult.data.model || null;
  session.vehicleYear = vehicleResult.data.year || null;
  session.vehicleColor = vehicleResult.data.color || null;
  session.state = STATE_AWAITING_PART;
  
  // Save vehicle to user's vehicles array
  user.upsertVehicle({
    plate: validation.normalized,
    make: vehicleResult.data.make,
    model: vehicleResult.data.model,
    year: vehicleResult.data.year,
    color: vehicleResult.data.color,
    isActiveData: vehicleResult.source === 'active'
  });
  
  await user.save();
  
  // Build vehicle details block without empty lines
  const detailsBlock = buildVehicleDetailsBlock({
    plate: validation.normalized,
    make: session.vehicleMake,
    model: session.vehicleModel,
    year: session.vehicleYear,
    color: session.vehicleColor
  });
  
  await sendAndSaveMessage(session, from, 'vehicleFound', {
    detailsBlock
  }, session.language, messenger);
  
  await sendAndSaveMessage(session, from, 'askPart', {}, session.language, messenger);
  
  return {
    stateChanged: true,
    action: 'vehicle_found',
    plate: validation.normalized,
    vehicleData: vehicleResult.data
  };
}

async function handleAwaitingPartState(session, user, text, from, messenger = defaultMessenger) {
  if (!text || text.trim().length === 0) {
    await sendAndSaveMessage(session, from, 'didNotUnderstand', {}, session.language, messenger);
    return {
      stateChanged: false,
      action: 'empty_text'
    };
  }
  
  const cleanText = text.trim();
  console.log(`📝 Part description received: ${cleanText.substring(0, 50)}...`);
  
  // Update session with part description
  session.partDescription = cleanText;
  
  // Send confirmation to user
  await sendAndSaveMessage(session, from, 'partReceived', {}, session.language, messenger);
  
  // Create internal PartRequest record
  // Build vehicle snapshot from session data (preferred) or user data (fallback)
  const plate = session.licensePlate || user.lastUsedVehiclePlate || 'UNKNOWN';
  
  // Prefer session vehicle data, fallback to user's last vehicle if needed
  let vehicleSnapshot = {
    plate,
    make: session.vehicleMake || null,
    model: session.vehicleModel || null,
    year: session.vehicleYear || null,
    color: session.vehicleColor || null,
    isActiveData: true // Default assumption; could be tracked more precisely
  };
  
  // If session doesn't have vehicle data, try to get it from user's vehicles
  if (!session.vehicleMake && !session.vehicleModel && user.lastUsedVehiclePlate) {
    const userVehicle = user.vehicles?.find(v => v.plate === user.lastUsedVehiclePlate);
    if (userVehicle) {
      vehicleSnapshot = {
        plate: userVehicle.plate,
        make: userVehicle.make || null,
        model: userVehicle.model || null,
        year: userVehicle.year || null,
        color: userVehicle.color || null,
        isActiveData: userVehicle.isActiveData !== undefined ? userVehicle.isActiveData : true
      };
    }
  }
  
  try {
    // Create PartRequest record
    // Note: For simplicity, we create one PartRequest per part description.
    // If user sends multiple messages in AWAITING_PART, each creates a new request.
    const now = new Date();
    const partRequest = await PartRequest.create({
      user: user._id,
      session: session._id,
      vehicle: vehicleSnapshot,
      partDescription: cleanText,
      origin: 'whatsapp',
      status: 'pending',
      // Phase 5: Support tracking timestamps
      lastBotInteractionAt: now,
      lastUserMessageAt: now,
      hasUnreadAfterBot: false
    });
    
    console.log(`✅ PartRequest created: ${partRequest._id}`);
    
    // Switch session to HUMAN mode after part request is created
    // This stops automatic bot replies and lets human agents take over
    session.mode = 'HUMAN';
    console.log(`🤝 Session switched to HUMAN mode for user ${user.phone}`);
    
    // Trigger internal notifications (non-blocking)
    // If notification fails, we log but don't affect user flow
    notifyNewPartRequest(partRequest, user, session).catch(error => {
      console.error(`❌ Error in notification service:`, error.message);
    });
    
  } catch (error) {
    console.error(`❌ Error creating PartRequest:`, error.message);
    // Don't throw - user already got confirmation, this is internal tracking only
  }
  
  return {
    stateChanged: false,
    action: 'part_received',
    partDescription: cleanText
  };
}

/**
 * Handles AWAITING_VEHICLE_CHOICE state.
 * User can reply 1 to reuse last vehicle or 2 to change car.
 */
async function handleAwaitingVehicleChoice(session, user, text, from, messenger = defaultMessenger) {
  const normalizedText = text.trim().toLowerCase();
  
  if (normalizedText === '1') {
    // Reuse last vehicle
    const vehicle = user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);
    
    if (!vehicle) {
      console.warn(`⚠️  Last vehicle ${user.lastUsedVehiclePlate} not found in user vehicles, falling back to AWAITING_PLATE`);
      session.state = STATE_AWAITING_PLATE;
      await session.save();
      await sendAndSaveMessage(session, from, 'welcome', {}, session.language, messenger);
      
      return {
        stateChanged: true,
        action: 'no_vehicle_fallback'
      };
    }
    
    console.log(`✅ User chose to reuse vehicle: ${vehicle.plate}`);
    
    // Copy vehicle data into session
    session.licensePlate = vehicle.plate;
    session.vehicleMake = vehicle.make || null;
    session.vehicleModel = vehicle.model || null;
    session.vehicleYear = vehicle.year || null;
    session.vehicleColor = vehicle.color || null;
    session.state = STATE_AWAITING_PART;
    
    // Update lastUsedAt
    vehicle.lastUsedAt = new Date();
    await user.save();
    
    // Build vehicle details block
    const detailsBlock = buildVehicleDetailsBlock({
      plate: vehicle.plate,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      color: vehicle.color
    });
    
    // Send vehicleFound + askPart
    await sendAndSaveMessage(session, from, 'vehicleFound', {
      detailsBlock
    }, session.language, messenger);
    
    await sendAndSaveMessage(session, from, 'askPart', {}, session.language, messenger);
    
    return {
      stateChanged: true,
      action: 'vehicle_reused',
      plate: vehicle.plate
    };
  }
  
  if (normalizedText === '2') {
    // Change vehicle: go to AWAITING_PLATE
    console.log(`🔄 User chose to change vehicle`);
    session.state = STATE_AWAITING_PLATE;
    await session.save();
    
    await sendAndSaveMessage(session, from, 'welcome', {}, session.language, messenger);
    
    return {
      stateChanged: true,
      action: 'change_vehicle'
    };
  }
  
  // Invalid input
  console.log(`⚠️  Invalid vehicle choice input: ${text}`);
  await sendAndSaveMessage(session, from, 'vehicleChoiceInvalid', {}, session.language, messenger);
  
  return {
    stateChanged: false,
    action: 'invalid_choice'
  };
}

export async function handleIncomingTextMessage({ from, text, whatsappMessageId, rawPayload }, options = {}) {
  const { messenger = defaultMessenger } = options;
  
  try {
    console.log(`💬 Processing text message from ${from}: "${text.substring(0, 50)}${text.length > 50 ? '...' : ''}"`);
    
    const user = await User.findOrCreateByPhone(from);
    let session = await getOrCreateSession(user);
    const isNewSession = !session.licensePlate && session.state === STATE_AWAITING_PLATE;
    
    // If session is in HUMAN mode, only save the message without bot processing
    if (session.mode === 'HUMAN') {
      console.log(`🤝 Session in HUMAN mode - saving message for human agent review`);
      
      session.lastInteractionAt = new Date();
      await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
      await session.save();
      
      // Update PartRequest with last user message timestamp
      const partRequest = await PartRequest.findOne({
        session: session._id,
        status: { $in: ['pending', 'in_progress'] }
      }).sort({ createdAt: -1 });
      
      if (partRequest) {
        partRequest.lastUserMessageAt = new Date();
        partRequest.hasUnreadAfterBot = true;
        await partRequest.save();
        console.log(`📝 Updated PartRequest ${partRequest._id} with user message`);
      }
      
      return {
        userId: user._id,
        sessionId: session._id,
        state: session.state,
        mode: 'HUMAN',
        actions: ['message_saved_for_human']
      };
    }
    
    // ===============================================
    // INACTIVITY / SESSION RESET LOGIC (STEP 4)
    // ===============================================
    const now = new Date();
    const msSinceLast = now - new Date(session.updatedAt);
    const idleMs = config.session.idleMinutes * 60 * 1000;
    const maxMs = config.session.maxAgeHours * 60 * 60 * 1000;
    
    // Case 1: Session exceeded max age - force close and restart
    if (msSinceLast > maxMs) {
      console.log(`⏰ Session exceeded max age (${config.session.maxAgeHours}h) - closing and restarting`);
      session.markClosed('max_age_exceeded');
      await session.save();
      
      // Create new session
      const detectedLang = detectLanguage(text);
      session = await Session.create({
        user: user._id,
        state: STATE_AWAITING_PLATE,
        status: 'active',
        mode: 'BOT',
        awaitingNewSessionConfirmation: false,
        language: detectedLang
      });
      
      console.log(`🌍 Session language detected: ${detectedLang}`);
      
      // Treat this as first message
      if (isLikelyLicensePlate(text)) {
        console.log(`🚗 First message is license plate - processing directly`);
        session.lastInteractionAt = now;
        await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
        
        const result = await handleAwaitingPlateState(session, user, text, from, messenger);
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: [result.action]
        };
      } else {
        console.log(`👋 First message is not license plate - sending greeting`);
        await sendAndSaveMessage(session, from, 'welcomeFirstMessage', {}, session.language, messenger);
        session.lastInteractionAt = now;
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: ['welcome_sent']
        };
      }
    }
    
    // Case 2: Session idle but not expired - ask if user wants to continue or restart
    if (msSinceLast > idleMs && !session.awaitingNewSessionConfirmation) {
      console.log(`⏰ Session idle for ${Math.round(msSinceLast / 60000)} minutes - asking user`);
      await sendAndSaveMessage(session, from, 'sessionIdleQuestion', {}, session.language, messenger);
      session.awaitingNewSessionConfirmation = true;
      session.lastInteractionAt = now;
      await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
      await session.save();
      
      return {
        userId: user._id,
        sessionId: session._id,
        state: session.state,
        mode: session.mode,
        actions: ['session_idle_question_sent']
      };
    }
    
    // Case 3: User is answering the "continue or restart" question
    if (session.awaitingNewSessionConfirmation) {
      const answer = text.trim();
      
      if (answer === '1') {
        console.log(`🔄 User chose to start new session`);
        session.markClosed('user_requested_new');
        await session.save();
        
        // Create new session
        const detectedLang = detectLanguage(text);
        const newSession = await Session.create({
          user: user._id,
          state: STATE_AWAITING_PLATE,
          status: 'active',
          mode: 'BOT',
          awaitingNewSessionConfirmation: false,
          language: detectedLang
        });
        
        console.log(`🌍 New session language detected: ${detectedLang}`);
        
        await sendAndSaveMessage(newSession, from, 'sessionRestartConfirm', {}, detectedLang, messenger);
        await saveInboundMessage(newSession, from, text, whatsappMessageId, rawPayload);
        newSession.lastInteractionAt = now;
        await newSession.save();
        
        return {
          userId: user._id,
          sessionId: newSession._id,
          state: newSession.state,
          mode: newSession.mode,
          actions: ['session_restarted']
        };
      } else if (answer === '2') {
        console.log(`▶️  User chose to continue existing session`);
        session.awaitingNewSessionConfirmation = false;
        await sendAndSaveMessage(session, from, 'sessionContinueConfirm', {}, session.language, messenger);
        await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
        session.lastInteractionAt = now;
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: ['session_continued']
        };
      } else {
        console.log(`⚠️  Invalid answer to session question - re-asking`);
        await sendAndSaveMessage(session, from, 'sessionIdleInvalidAnswer', {}, session.language, messenger);
        await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
        session.lastInteractionAt = now;
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: ['invalid_session_answer']
        };
      }
    }
    
    // ===============================================
    // FIRST MESSAGE FLOW (STEP 3)
    // ===============================================
    // Check if this is the first message in a new session (no license plate set yet, in AWAITING_PLATE state)
    if (isNewSession) {
      console.log(`🆕 New session - checking if first message is license plate`);
      
      if (isLikelyLicensePlate(text)) {
        console.log(`🚗 First message is license plate - processing directly`);
        // Directly route to plate handling logic
        session.lastInteractionAt = now;
        await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
        
        const result = await handleAwaitingPlateState(session, user, text, from, messenger);
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: [result.action]
        };
      } else {
        console.log(`👋 First message is not license plate - sending greeting`);
        await sendAndSaveMessage(session, from, 'welcomeFirstMessage', {}, session.language, messenger);
        session.lastInteractionAt = now;
        await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
        await session.save();
        
        return {
          userId: user._id,
          sessionId: session._id,
          state: session.state,
          mode: session.mode,
          actions: ['welcome_sent']
        };
      }
    }
    
    // ===============================================
    // EXISTING BOT FLOW (unchanged)
    // ===============================================
    // Check if this is a brand new session in AWAITING_VEHICLE_CHOICE state
    // If so, we need to send the vehicle choice interactive buttons
    const isNewVehicleChoiceSession = session.state === STATE_AWAITING_VEHICLE_CHOICE && 
                                      !session.licensePlate;
    
    if (isNewVehicleChoiceSession) {
      const vehicle = user.vehicles.find(v => v.plate === user.lastUsedVehiclePlate);
      
      if (vehicle) {
        const detailsBlock = buildVehicleDetailsBlock({
          plate: vehicle.plate,
          make: vehicle.make,
          model: vehicle.model,
          year: vehicle.year,
          color: vehicle.color
        });
        
        // Send vehicle choice message (interactive buttons for Meta, text for Twilio)
        const result = await messenger.sendVehicleChoice({
          to: from,
          language: session.language || 'he',
          detailsBlock
        });
        
        // Persist outbound message for audit trail
        if (result.success) {
          await saveOutboundMessage(
            session,
            from,
            'reuseVehicleQuestion',
            result.bodyText || detailsBlock,
            result.messageId
          );
        }
      }
    }
    
    session.lastInteractionAt = now;
    
    await saveInboundMessage(session, from, text, whatsappMessageId, rawPayload);
    
    let result = { stateChanged: false };
    
    switch (session.state) {
      case STATE_AWAITING_PLATE:
        result = await handleAwaitingPlateState(session, user, text, from, messenger);
        break;
      
      case STATE_AWAITING_VEHICLE_CHOICE:
        result = await handleAwaitingVehicleChoice(session, user, text, from, messenger);
        break;
        
      case STATE_AWAITING_PART:
        result = await handleAwaitingPartState(session, user, text, from, messenger);
        break;
        
      case STATE_COMPLETED:
        console.log('🔄 Session completed, creating new session');
        session.markClosed('completed');
        await session.save();
        
        const newSession = await Session.create({
          user: user._id,
          state: STATE_AWAITING_PLATE,
          status: 'active',
          mode: 'BOT',
          awaitingNewSessionConfirmation: false
        });
        
        await sendAndSaveMessage(newSession, from, 'welcome', {}, session.language, messenger);
        
        result = {
          stateChanged: true,
          action: 'session_restarted',
          newSessionId: newSession._id
        };
        
        await newSession.save();
        
        return {
          userId: user._id,
          sessionId: newSession._id,
          state: newSession.state,
          mode: newSession.mode,
          actions: [result.action]
        };
        
      default:
        console.warn(`⚠️  Unknown state: ${session.state}`);
        await sendAndSaveMessage(session, from, 'didNotUnderstand', {}, session.language, messenger);
        result = {
          stateChanged: false,
          action: 'unknown_state'
        };
    }
    
    await session.save();
    
    console.log(`✅ Conversation handled - State: ${session.state}, Action: ${result.action}`);
    
    return {
      userId: user._id,
      sessionId: session._id,
      state: session.state,
      mode: session.mode,
      actions: [result.action]
    };
    
  } catch (error) {
    console.error('❌ Error in handleIncomingTextMessage:', error);
    throw error;
  }
}

export async function handleNewUserFirstMessage(from, whatsappMessageId, rawPayload, options = {}) {
  const { messenger = defaultMessenger } = options;
  
  try {
    const user = await User.findOrCreateByPhone(from);
    const session = await getOrCreateSession(user);
    
    await sendAndSaveMessage(session, from, 'welcome', {}, session.language, messenger);
    
    await session.save();
    
    return {
      userId: user._id,
      sessionId: session._id,
      state: session.state,
      actions: ['welcome_sent']
    };
  } catch (error) {
    console.error('❌ Error in handleNewUserFirstMessage:', error);
    throw error;
  }
}

export default {
  handleIncomingTextMessage,
  handleNewUserFirstMessage,
  defaultMessenger
};

