/**
 * Studio Conversation Service
 * 
 * Implements a user-based finite-state machine for Twilio Studio integration.
 * Each user has a state field that tracks their position in the conversation flow.
 * 
 * States:
 * - idle: No active flow, new conversation
 * - awaiting_plate: Waiting for license plate input
 * - menu_for_saved_car: User has saved vehicle, choosing between options 1 or 2
 * - awaiting_part_for_saved_car: Waiting for part description for saved car
 * - awaiting_part_for_new_car: Waiting for part description for newly resolved car
 */

import User from '../models/User.js';
import Session from '../models/Session.js';
import Message from '../models/Message.js';
import PartRequest from '../models/PartRequest.js';
import { getMessage } from '../i18n/index.js';
import { fetchVehicleByPlate } from './vehicle.service.js';
import { isValidIsraeliPlate } from '../utils/licensePlate.js';
import { createHandoffConversation, handleHumanModeMessage } from './human.handoff.service.js';
import { notifyNewPartRequest } from './notification.service.js';

/**
 * Appends the restart hint to user-facing replies.
 * @param {string} text - The reply text
 * @param {string} lng - Language code
 * @returns {string} Text with restart hint appended
 */
function withRestartHint(text, lng = 'he') {
  const hint = getMessage(lng, 'restartHint', {});
  return `${text}\n\n${hint}`;
}

/**
 * Loads or creates a user by phone number.
 * @param {string} phone - Normalized phone number
 * @returns {Promise<object>} User document
 */
export async function loadOrCreateUser(phone) {
  let user = await User.findOne({ phone });
  
  if (!user) {
    console.log(`📝 [StudioConvo] Creating new user: ${phone}`);
    user = await User.create({
      phone,
      language: 'he',
      state: 'idle'
    });
  }
  
  return user;
}

/**
 * Extracts a valid Israeli license plate (7-8 consecutive digits) from text.
 * @param {string} text - Message text
 * @returns {string|null} Normalized plate or null if not found
 */
export function extractPlateFromText(text) {
  console.log(`[PlateDebug] 🔍 extractPlateFromText called`);
  console.log(`[PlateDebug] 📝 Raw text input: "${text}"`);
  console.log(`[PlateDebug] 📝 Text type: ${typeof text}`);
  console.log(`[PlateDebug] 📝 Text length: ${text ? text.length : 'N/A'}`);
  
  if (!text || typeof text !== 'string') {
    console.log(`[PlateDebug] ❌ Invalid input (null or not string)`);
    return null;
  }
  
  // Extract digits only for debugging
  const digitsOnly = text.replace(/\D/g, '');
  console.log(`[PlateDebug] 🔢 Digits only: "${digitsOnly}"`);
  console.log(`[PlateDebug] 🔢 Digits length: ${digitsOnly.length}`);
  
  // Look for 7-8 consecutive digits
  const match = text.match(/\d{7,8}/);
  console.log(`[PlateDebug] 🎯 Regex match result: ${match ? match[0] : 'null'}`);
  
  if (!match) {
    console.log(`[PlateDebug] ❌ No 7-8 digit sequence found`);
    return null;
  }
  
  const plate = match[0];
  console.log(`[PlateDebug] 🚗 Extracted plate candidate: "${plate}"`);
  
  const validation = isValidIsraeliPlate(plate);
  console.log(`[PlateDebug] ✅ Validation result - valid: ${validation.valid}, normalized: ${validation.normalized}`);
  
  const result = validation.valid ? validation.normalized : null;
  console.log(`[PlateDebug] 🏁 Final result: ${result}`);
  
  return result;
}

/**
 * Builds a formatted vehicle details block.
 * @param {object} vehicle - Vehicle data
 * @returns {string} Formatted details block
 */
function buildVehicleDetailsBlock(vehicle) {
  const { plate, make, model, year, color } = vehicle || {};
  const lines = [];
  
  lines.push('🚗 הרכב השמור שלך:');
  
  if (make || model) {
    const vehicleName = [make, model].filter(Boolean).join(' ');
    lines.push(`   ${vehicleName}`);
  }
  
  if (year) {
    lines.push(`📅 שנה: ${year}`);
  }
  
  if (color) {
    lines.push(`🎨 צבע: ${color}`);
  }
  
  if (plate) {
    lines.push(`📛 מספר רישוי: ${plate}`);
  }
  
  return lines.join('\n');
}

/**
 * Handles the "idle" state - user has no active flow.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleIdle(user, messageBody) {
  console.log(`[StudioConvo] handleIdle - user: ${user.phone}`);
  
  // Check if user has a saved vehicle
  if (user.lastVehicle && user.lastPlate) {
    console.log(`[StudioConvo] User has saved vehicle: ${user.lastPlate}`);
    
    // Build vehicle details block
    const detailsBlock = buildVehicleDetailsBlock(user.lastVehicle);
    
    // Send greeting with menu
    const reply = getMessage(user.language || 'he', 'savedVehicleMenu', { detailsBlock });
    
    // Update state to menu_for_saved_car
    user.state = 'menu_for_saved_car';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  } else {
    console.log(`[StudioConvo] No saved vehicle, asking for plate`);
    
    // No saved vehicle, ask for plate
    const reply = getMessage(user.language || 'he', 'welcome', {});
    
    // Update state to awaiting_plate
    user.state = 'awaiting_plate';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
}

/**
 * Handles the "menu_for_saved_car" state - user choosing option 1 or 2.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleMenuForSavedCar(user, messageBody) {
  console.log(`[StudioConvo] handleMenuForSavedCar - user: ${user.phone}, message: "${messageBody}"`);
  
  const normalizedInput = messageBody.trim();
  
  if (normalizedInput === '1') {
    console.log(`[StudioConvo] User chose option 1: search parts for saved car`);
    
    // Ask for part description for saved car
    const reply = getMessage(user.language || 'he', 'askPartForSavedCar', {});
    
    // Update state
    user.state = 'awaiting_part_for_saved_car';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  } else if (normalizedInput === '2') {
    console.log(`[StudioConvo] User chose option 2: search for new car`);
    
    // Ask for new license plate
    const reply = getMessage(user.language || 'he', 'welcome', {});
    
    // Update state
    user.state = 'awaiting_plate';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  } else {
    console.log(`[StudioConvo] Invalid menu choice: "${normalizedInput}"`);
    
    // Invalid input, ask again
    const reply = getMessage(user.language || 'he', 'menuInvalidChoice', {});
    
    // Keep state as menu_for_saved_car
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
}

/**
 * Handles the "awaiting_plate" state - waiting for license plate.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleAwaitingPlate(user, messageBody) {
  console.log(`[StudioConvo] ========================================`);
  console.log(`[StudioConvo] handleAwaitingPlate - START`);
  console.log(`[StudioConvo] handleAwaitingPlate - user: ${user.phone}`);
  console.log(`[StudioConvo] handleAwaitingPlate - incoming text: "${messageBody}"`);
  console.log(`[StudioConvo] handleAwaitingPlate - text length: ${messageBody ? messageBody.length : 'N/A'}`);
  console.log(`[StudioConvo] handleAwaitingPlate - text type: ${typeof messageBody}`);
  console.log(`[StudioConvo] ========================================`);
  
  // Try to extract valid plate
  const plate = extractPlateFromText(messageBody);
  
  console.log(`[StudioConvo] handleAwaitingPlate - extracted plate result: ${plate}`);
  
  if (!plate) {
    console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: invalid plate format, asking user to retry`);
    console.log(`[StudioConvo] handleAwaitingPlate - original message was: "${messageBody}"`);
    
    // Invalid plate, ask again
    const reply = getMessage(user.language || 'he', 'invalidPlateRetry', {});
    
    // Keep state as awaiting_plate
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] handleAwaitingPlate - Valid plate extracted: ${plate}, calling gov API...`);
  
  // Call government API to resolve vehicle
  const vehicleResult = await fetchVehicleByPlate(plate);
  
  console.log(`[StudioConvo] handleAwaitingPlate - Gov API returned - found: ${vehicleResult.found}`);
  
  if (!vehicleResult.found) {
    console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: plate not found in gov API, asking user to retry`);
    console.log(`[StudioConvo] handleAwaitingPlate - plate was: ${plate}`);
    
    // Vehicle not found, ask to retry
    const reply = getMessage(user.language || 'he', 'plateNotFoundRetry', {});
    
    // Keep state as awaiting_plate
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: vehicle resolved successfully for plate ${plate}`);
  console.log(`[StudioConvo] handleAwaitingPlate - Vehicle: ${vehicleResult.data.make} ${vehicleResult.data.model}`);
  
  // Save vehicle to user
  user.lastPlate = plate;
  user.lastVehicle = {
    plate,
    make: vehicleResult.data.make,
    model: vehicleResult.data.model,
    year: vehicleResult.data.year,
    color: vehicleResult.data.color
  };
  
  // Also update the vehicles array for backward compatibility
  user.upsertVehicle({
    plate,
    make: vehicleResult.data.make,
    model: vehicleResult.data.model,
    year: vehicleResult.data.year,
    color: vehicleResult.data.color,
    isActiveData: vehicleResult.source === 'active'
  });
  
  user.state = 'awaiting_part_for_new_car';
  await user.save();
  
  // Build vehicle details and reply
  const detailsBlock = buildVehicleDetailsBlock(user.lastVehicle);
  const vehicleFoundMsg = getMessage(user.language || 'he', 'vehicleFound', { detailsBlock });
  const askPartMsg = getMessage(user.language || 'he', 'askPartForNewCar', {});
  
  const reply = `${vehicleFoundMsg}\n\n${askPartMsg}`;
  
  return {
    reply,
    handoff: false,
    handoff_message: null
  };
}

/**
 * Handles the "awaiting_part_for_saved_car" state.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleAwaitingPartForSavedCar(user, messageBody) {
  console.log(`[StudioConvo] handleAwaitingPartForSavedCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo] Empty part description`);
    
    // Empty description, ask again
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    // Keep state - no restart hint for error messages
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] Part description received: "${partDescription}"`);
  
  // Customer-facing message (WhatsApp user sees this) - using i18n
  const customerReply = getMessage(user.language || 'he', 'partReceived', {});
  
  // No longer generating formatted agentSummary - frontend will build panel from raw fields
  const agentSummary = null;
  
  const vehicle = user.lastVehicle || {};
  
  console.log(`[StudioConvo] 📱 Customer reply (sent to WhatsApp): "${customerReply.substring(0, 80)}..."`);
  console.log(`[StudioConvo] 🤝 Creating handoff conversation for agent dashboard`);
  
  // Create handoff conversation for agent dashboard
  // Frontend will compose rich summary from structured fields (part, vehicle, plate, phone)
  try {
    await createHandoffConversation(user, partDescription, agentSummary);
    console.log(`[StudioConvo] ✅ Handoff conversation created for agent dashboard`);
  } catch (error) {
    console.error(`[StudioConvo] Error creating handoff conversation:`, error);
    // Don't fail the whole flow, just log
  }
  
  // Reset state to idle for next conversation
  user.state = 'idle';
  await user.save();
  
  // Create PartRequest record for tracking (legacy, still used)
  try {
    // Find or create a session for this user
    let session = await Session.findOne({ user: user._id, status: 'active' });
    if (!session) {
      session = await Session.create({
        user: user._id,
        state: 'AWAITING_PART',
        status: 'active',
        mode: 'BOT',
        licensePlate: user.lastPlate,
        vehicleMake: vehicle.make,
        vehicleModel: vehicle.model,
        vehicleYear: vehicle.year,
        vehicleColor: vehicle.color,
        language: user.language || 'he'
      });
    }
    
    const partRequest = await PartRequest.create({
      user: user._id,
      session: session._id,
      vehicle: {
        plate: user.lastPlate,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        color: vehicle.color,
        isActiveData: true
      },
      partDescription: partDescription,
      origin: 'studio',
      agentSummary: agentSummary,
      status: 'pending',
      lastBotInteractionAt: new Date(),
      lastUserMessageAt: new Date(),
      hasUnreadAfterBot: false
    });
    
    // Mark session as HUMAN mode for handoff
    session.mode = 'HUMAN';
    await session.save();
    
    console.log(`[StudioConvo] PartRequest created, session marked for handoff`);
    console.log(`[StudioConvo] ✅ PartRequest ID: ${partRequest._id}, triggering notification...`);
    
    // Trigger internal notification (non-blocking)
    // This sends email to team when customer creates part request via Studio flow
    notifyNewPartRequest(partRequest, user, session).catch(error => {
      console.error(`[StudioConvo] ❌ Notification failed for PartRequest ${partRequest._id}:`, error.message);
    });
    
  } catch (error) {
    console.error(`[StudioConvo] Error creating PartRequest:`, error);
    // Don't fail the whole flow, just log
  }
  
  // Return: customerReply goes to WhatsApp user, no formatted summary (frontend builds panel)
  return {
    reply: customerReply,
    handoff: true,
    handoff_message: null
  };
}

/**
 * Handles the "awaiting_part_for_new_car" state.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleAwaitingPartForNewCar(user, messageBody) {
  console.log(`[StudioConvo] handleAwaitingPartForNewCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo] Empty part description`);
    
    // Empty description, ask again
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    // Keep state - no restart hint for error messages
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] Part description received: "${partDescription}"`);
  
  // Customer-facing message (WhatsApp user sees this) - using i18n
  const customerReply = getMessage(user.language || 'he', 'partReceived', {});
  
  // No longer generating formatted agentSummary - frontend will build panel from raw fields
  const agentSummary = null;
  
  const vehicle = user.lastVehicle || {};
  
  console.log(`[StudioConvo] 📱 Customer reply (sent to WhatsApp): "${customerReply.substring(0, 80)}..."`);
  console.log(`[StudioConvo] 🤝 Creating handoff conversation for agent dashboard`);
  
  // Create handoff conversation for agent dashboard
  // Frontend will compose rich summary from structured fields (part, vehicle, plate, phone)
  try {
    await createHandoffConversation(user, partDescription, agentSummary);
    console.log(`[StudioConvo] ✅ Handoff conversation created for agent dashboard`);
  } catch (error) {
    console.error(`[StudioConvo] Error creating handoff conversation:`, error);
    // Don't fail the whole flow, just log
  }
  
  // Reset state to idle for next conversation
  user.state = 'idle';
  await user.save();
  
  // Create PartRequest record for tracking (legacy, still used)
  try {
    // Find or create a session for this user
    let session = await Session.findOne({ user: user._id, status: 'active' });
    if (!session) {
      session = await Session.create({
        user: user._id,
        state: 'AWAITING_PART',
        status: 'active',
        mode: 'BOT',
        licensePlate: user.lastPlate,
        vehicleMake: vehicle.make,
        vehicleModel: vehicle.model,
        vehicleYear: vehicle.year,
        vehicleColor: vehicle.color,
        language: user.language || 'he'
      });
    }
    
    const partRequest = await PartRequest.create({
      user: user._id,
      session: session._id,
      vehicle: {
        plate: user.lastPlate,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        color: vehicle.color,
        isActiveData: true
      },
      partDescription: partDescription,
      origin: 'studio',
      agentSummary: agentSummary,
      status: 'pending',
      lastBotInteractionAt: new Date(),
      lastUserMessageAt: new Date(),
      hasUnreadAfterBot: false
    });
    
    // Mark session as HUMAN mode for handoff
    session.mode = 'HUMAN';
    await session.save();
    
    console.log(`[StudioConvo] PartRequest created, session marked for handoff`);
    console.log(`[StudioConvo] ✅ PartRequest ID: ${partRequest._id}, triggering notification...`);
    
    // Trigger internal notification (non-blocking)
    // This sends email to team when customer creates part request via Studio flow
    notifyNewPartRequest(partRequest, user, session).catch(error => {
      console.error(`[StudioConvo] ❌ Notification failed for PartRequest ${partRequest._id}:`, error.message);
    });
    
  } catch (error) {
    console.error(`[StudioConvo] Error creating PartRequest:`, error);
    // Don't fail the whole flow, just log
  }
  
  // Return: customerReply goes to WhatsApp user, no formatted summary (frontend builds panel)
  return {
    reply: customerReply,
    handoff: true,
    handoff_message: null
  };
}

/**
 * Main handler for incoming messages in Studio integration.
 * Routes to appropriate state handler based on user's current state.
 * 
 * @param {string} phone - Normalized phone number
 * @param {string} messageBody - Incoming message text
 * @returns {Promise<object>} Response object with reply, handoff, handoff_message
 */
export async function handleStudioMessage(phone, messageBody) {
  try {
    console.log(`[StudioConvo] ============================================================`);
    console.log(`[StudioConvo] handleStudioMessage - ENTRY POINT`);
    console.log(`[StudioConvo] Processing message from ${phone}`);
    console.log(`[StudioConvo] Message text received: "${messageBody}"`);
    console.log(`[StudioConvo] Message length: ${messageBody ? messageBody.length : 'N/A'}`);
    console.log(`[StudioConvo] Message type: ${typeof messageBody}`);
    console.log(`[StudioConvo] ============================================================`);
    
    // Load or create user
    const user = await loadOrCreateUser(phone);
    
    console.log(`[StudioConvo] User loaded - phone: ${user.phone}`);
    console.log(`[StudioConvo] User current state: ${user.state}`);
    console.log(`[StudioConvo] User current mode: ${user.mode || 'bot'}`);
    console.log(`[StudioConvo] User lastPlate: ${user.lastPlate || 'none'}`);
    console.log(`[StudioConvo] User lastVehicle: ${user.lastVehicle ? JSON.stringify(user.lastVehicle) : 'none'}`);
    
    // Global reset command check: "חדש" or "New" (case-insensitive)
    // IMPORTANT: Check this BEFORE human mode, so users can reset from human mode
    const rawText = (messageBody || '').trim();
    const lower = rawText.toLowerCase();
    const isResetCommand = lower === 'new' || lower === 'חדש';
    
    if (isResetCommand) {
      console.log(`[StudioConvo] 🔄 Global reset command detected: "${rawText}"`);
      console.log(`[StudioConvo] Resetting user state from "${user.state}" to "idle"`);
      console.log(`[StudioConvo] Resetting user mode from "${user.mode}" to "bot"`);
      console.log(`[StudioConvo] Clearing lastPlate and lastVehicle`);
      
      // Reset state to idle, return to bot mode, and clear vehicle data
      user.state = 'idle';
      user.mode = 'bot';
      user.lastPlate = null;
      user.lastVehicle = null;
      await user.save();
      
      // Return welcome message asking for license plate (like new user)
      const welcomeReply = getMessage(user.language || 'he', 'welcome', {});
      
      // Apply restart hint
      return {
        reply: withRestartHint(welcomeReply, user.language || 'he'),
        handoff: false,
        handoff_message: null
      };
    }
    
    // Check if user is in human mode (conversation with agent)
    // This check comes AFTER reset command so users can reset from human mode
    if (user.mode === 'human') {
      console.log(`[StudioConvo] 👤 User is in HUMAN mode, checking for open conversation`);
      
      // Defensive check: Ensure user has an open conversation
      // This handles edge cases where conversation was closed but mode wasn't reset
      const Conversation = (await import('../models/Conversation.js')).default;
      const openConversation = await Conversation.findOne({
        userId: user._id,
        status: 'open'
      });

      if (!openConversation) {
        console.warn(`[StudioConvo] ⚠️  User in HUMAN mode but no open conversation found. Auto-resetting to BOT mode.`);
        console.warn(`[StudioConvo] userId=${user._id}, phone=${user.phone}`);
        
        // Reset user to bot mode
        user.mode = 'bot';
        user.state = 'idle';
        user.partDescription = null;
        await user.save();
        
        console.log(`[StudioConvo] ✅ User auto-reset to bot mode, continuing with bot flow`);
        
        // Continue with bot flow (will be handled by the switch statement below)
      } else {
        // User has an open conversation, route to human handoff
        console.log(`[StudioConvo] Open conversation found: ${openConversation._id}, routing to agent`);
        console.log(`[StudioConvo] 💬 Passing message to handleHumanModeMessage: "${messageBody}"`);
        
        const humanModeResponse = await handleHumanModeMessage(user, messageBody);
        
        console.log(`[StudioConvo] ✅ Human mode response - reply: "${humanModeResponse.reply}", handoff: ${humanModeResponse.handoff}, handoff_message: ${humanModeResponse.handoff_message ? 'present' : 'null'}`);
        
        return humanModeResponse;
      }
    }
    
    // Route to appropriate handler based on state
    let result;
    
    switch (user.state) {
      case 'idle':
        result = await handleIdle(user, messageBody);
        break;
      
      case 'menu_for_saved_car':
        result = await handleMenuForSavedCar(user, messageBody);
        break;
      
      case 'awaiting_plate':
        result = await handleAwaitingPlate(user, messageBody);
        break;
      
      case 'awaiting_part_for_saved_car':
        result = await handleAwaitingPartForSavedCar(user, messageBody);
        break;
      
      case 'awaiting_part_for_new_car':
        result = await handleAwaitingPartForNewCar(user, messageBody);
        break;
      
      default:
        console.warn(`[StudioConvo] Unknown state: ${user.state}, resetting to idle`);
        user.state = 'idle';
        await user.save();
        result = await handleIdle(user, messageBody);
        break;
    }
    
    // Apply restart hint to all non-handoff replies
    // Handoff replies already have user-facing confirmation without hint
    if (!result.handoff) {
      result.reply = withRestartHint(result.reply, user.language || 'he');
    }
    
    return result;
    
  } catch (error) {
    console.error(`[StudioConvo] Error in handleStudioMessage:`, error);
    
    // Return safe fallback response
    return {
      reply: 'מצטער, נתקלתי בבעיה טכנית. אנא נסה שוב מאוחר יותר.',
      handoff: false,
      handoff_message: null
    };
  }
}

export default {
  handleStudioMessage,
  loadOrCreateUser,
  extractPlateFromText,
  handleIdle,
  handleMenuForSavedCar,
  handleAwaitingPlate,
  handleAwaitingPartForSavedCar,
  handleAwaitingPartForNewCar
};

