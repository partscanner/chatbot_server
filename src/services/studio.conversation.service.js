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
import Conversation from '../models/Conversation.js';
import { getMessage } from '../i18n/index.js';
import { fetchVehicleByPlate } from './vehicle.service.js';
import { isValidIsraeliPlate } from '../utils/licensePlate.js';
import { createHandoffConversation, handleHumanModeMessage } from './human.handoff.service.js';
import { notifyNewPartRequest } from './notification.service.js';
import { shortId } from '../utils/requestId.js';
import { executePreHandoff } from './preHandoff.service.js';
import AutoLinksRequest from '../models/AutoLinksRequest.js';
import { formatN8nResults, hasResults } from '../utils/formatN8nResults.js';
import { emitPreHandoffResult } from './socket.service.js';
import config from '../config/runtimeEnv.js';
import { enqueueAutoLinksSend } from '../infrastructure/queue/enqueueService.js';
import { EnqueueError } from '../infrastructure/queue/EnqueueError.js';
import { buildPanelUrl } from '../utils/panelUrl.js';

/**
 * Normalize vehicle data for AutoLinksRequest
 * Maps `make` → `manufacturer` and ensures required fields
 * 
 * @param {object} vehicle - Raw vehicle object from user.lastVehicle
 * @param {string} fallbackPlate - Fallback plate from user.lastPlate
 * @returns {object} Normalized vehicle with manufacturer
 */
function normalizeVehicleForEnqueue(vehicle, fallbackPlate = '') {
  const normalized = {
    plate: vehicle.plate || fallbackPlate || '',
    manufacturer: vehicle.manufacturer || vehicle.make || '',
    year: vehicle.year || '',
    model: vehicle.model || '',
    color: vehicle.color || '',
    kinui_mishari: vehicle.kinui_mishari || ''
  };
  
  return normalized;
}

/**
 * Build agent summary line for automation status.
 * Phase 2 Patch: Add fallback visibility for agents.
 * Phase 3: Make explicit whether user received auto-results.
 * 
 * @param {Object} preHandoffResult - Pre-handoff automation result
 * @returns {string} Agent-visible automation status line
 */
function buildAutomationStatusLine(preHandoffResult) {
  const { status, results, errorCode } = preHandoffResult;
  
  switch (status) {
    case 'success_with_results':
      return `Automation: success_with_results (sent_to_user=YES, count=${results?.length || 0})`;
    case 'success_empty':
      return `Automation: success_empty (sent_to_user=NO)`;
    case 'failed':
      return `Automation: failed (${errorCode || 'UNKNOWN'}) (sent_to_user=NO)`;
    case 'disabled':
      return `Automation: disabled (sent_to_user=NO)`;
    default:
      return `Automation: unknown (${status}) (sent_to_user=NO)`;
  }
}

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
 * @param {string} requestId - Request correlation ID (optional)
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleAwaitingPartForSavedCar(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  console.log(`[StudioConvo][rid:${rid}] handleAwaitingPartForSavedCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo][rid:${rid}] Empty part description`);
    
    // Empty description, ask again
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    // Keep state - no restart hint for error messages
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo][rid:${rid}] Part description received: "${partDescription}"`);
  
  // Phase 2: Check if async auto-links is enabled
  if (config.autoLinks.asyncEnabled) {
    console.log(`[StudioConvo][rid:${rid}] 🚀 Async auto-links ENABLED - enqueueing job`);
    
    try {
      // Phase 2: NO conversation creation in webhook (worker will create it in Phase 3)
      const rawVehicle = user.lastVehicle || {};
      const vehicle = normalizeVehicleForEnqueue(rawVehicle, user.lastPlate);
      
      // Defensive guard: manufacturer is required by AutoLinksRequest schema
      if (!vehicle.manufacturer) {
        console.error(`[StudioConvo][rid:${rid}] ❌ Missing vehicle.manufacturer after normalization`);
        console.error(`[StudioConvo][rid:${rid}]    Raw vehicle: ${JSON.stringify(rawVehicle)}`);
        
        const errorMessage = getMessage(user.language || 'he', 'systemError', {});
        user.state = 'idle';
        await user.save();
        
        return {
          reply: errorMessage,
          handoff: false,
          handoff_message: null,
        };
      }
      
      // Enqueue the job for async processing
      const enqueueResult = await enqueueAutoLinksSend({
        userId: user._id.toString(),
        userPhone: user.phone,
        // Phase 2: conversationId removed
        plate: vehicle.plate,
        partDescription,
        vehicle,
        language: user.language || 'he',
        webhookRequestId: requestId,
      });
      
      console.log(`[StudioConvo][rid:${rid}] ✅ Job enqueued: ${enqueueResult.jobId}`);
      console.log(`[StudioConvo][rid:${rid}] ✅ RequestId: ${enqueueResult.requestId}`);
      
      // Phase 2: Return panel URL to user
      const panelUrl = buildPanelUrl(enqueueResult.requestId);
      const processingMessage = getMessage(
        user.language || 'he',
        'processingWithPanel',
        { panelUrl }
      );
      
      // Reset user state
      user.state = 'idle';
      await user.save();
      
      return {
        reply: processingMessage,
        handoff: false,
        handoff_message: null,
      };
    } catch (err) {
      console.error(`[StudioConvo][rid:${rid}] ❌ Failed to enqueue job: ${err.message}`);
      
      // Phase 2: Check if EnqueueError with requestId
      if (err instanceof EnqueueError && err.requestId) {
        console.log(`[StudioConvo][rid:${rid}] ⚠️  Enqueue failed but requestId available: ${err.requestId}`);
        
        const panelUrl = buildPanelUrl(err.requestId);
        const errorMessage = getMessage(user.language || 'he', 'systemError', {});
        
        const reply = panelUrl
          ? `${errorMessage}\n\nתוכל לעקוב אחר הבקשה כאן:\n${panelUrl}`
          : errorMessage;
        
        user.state = 'idle';
        await user.save();
        
        return {
          reply,
          handoff: false,
          handoff_message: null,
        };
      }
      
      // No requestId - generic system error
      console.error(`[StudioConvo][rid:${rid}] ❌ No requestId available - cannot provide panel URL`);
      
      const systemError = getMessage(user.language || 'he', 'systemError', {});
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: systemError,
        handoff: false,
        handoff_message: null,
      };
    }
  }
  
  // Phase 2: If async is disabled, return simple acknowledgment
  // (Synchronous fallback path removed - worker handles all link production)
  console.log(`[StudioConvo][rid:${rid}] ℹ️  Async auto-links DISABLED - returning simple acknowledgment`);
  
  const ackMessage = getMessage(user.language || 'he', 'partReceivedNeutral', {});
  
  user.state = 'idle';
  await user.save();
  
  return {
    reply: ackMessage,
    handoff: false,
    handoff_message: null,
  };
}

/**
 * Handles the "awaiting_part_for_new_car" state.
 * @param {object} user - User document
 * @param {string} messageBody - Incoming message text
 * @param {string} requestId - Request correlation ID (optional)
 * @returns {Promise<object>} Response with reply, handoff, handoff_message
 */
export async function handleAwaitingPartForNewCar(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  console.log(`[StudioConvo][rid:${rid}] handleAwaitingPartForNewCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo][rid:${rid}] Empty part description`);
    
    // Empty description, ask again
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    // Keep state - no restart hint for error messages
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo][rid:${rid}] Part description received: "${partDescription}"`);
  
  // Phase 2: Check if async auto-links is enabled
  if (config.autoLinks.asyncEnabled) {
    console.log(`[StudioConvo][rid:${rid}] 🚀 Async auto-links ENABLED - enqueueing job`);
    
    try {
      // Phase 2: NO conversation creation in webhook (worker will create it in Phase 3)
      const rawVehicle = user.lastVehicle || {};
      const vehicle = normalizeVehicleForEnqueue(rawVehicle, user.lastPlate);
      
      // Defensive guard: manufacturer is required by AutoLinksRequest schema
      if (!vehicle.manufacturer) {
        console.error(`[StudioConvo][rid:${rid}] ❌ Missing vehicle.manufacturer after normalization`);
        console.error(`[StudioConvo][rid:${rid}]    Raw vehicle: ${JSON.stringify(rawVehicle)}`);
        
        const errorMessage = getMessage(user.language || 'he', 'systemError', {});
        user.state = 'idle';
        await user.save();
        
        return {
          reply: errorMessage,
          handoff: false,
          handoff_message: null,
        };
      }
      
      // Enqueue the job for async processing
      const enqueueResult = await enqueueAutoLinksSend({
        userId: user._id.toString(),
        userPhone: user.phone,
        // Phase 2: conversationId removed
        plate: vehicle.plate,
        partDescription,
        vehicle,
        language: user.language || 'he',
        webhookRequestId: requestId,
      });
      
      console.log(`[StudioConvo][rid:${rid}] ✅ Job enqueued: ${enqueueResult.jobId}`);
      console.log(`[StudioConvo][rid:${rid}] ✅ RequestId: ${enqueueResult.requestId}`);
      
      // Phase 2: Return panel URL to user
      const panelUrl = buildPanelUrl(enqueueResult.requestId);
      const processingMessage = getMessage(
        user.language || 'he',
        'processingWithPanel',
        { panelUrl }
      );
      
      // Reset user state
      user.state = 'idle';
      await user.save();
      
      return {
        reply: processingMessage,
        handoff: false,
        handoff_message: null,
      };
    } catch (err) {
      console.error(`[StudioConvo][rid:${rid}] ❌ Failed to enqueue job: ${err.message}`);
      
      // Phase 2: Check if EnqueueError with requestId
      if (err instanceof EnqueueError && err.requestId) {
        console.log(`[StudioConvo][rid:${rid}] ⚠️  Enqueue failed but requestId available: ${err.requestId}`);
        
        const panelUrl = buildPanelUrl(err.requestId);
        const errorMessage = getMessage(user.language || 'he', 'systemError', {});
        
        const reply = panelUrl
          ? `${errorMessage}\n\nתוכל לעקוב אחר הבקשה כאן:\n${panelUrl}`
          : errorMessage;
        
        user.state = 'idle';
        await user.save();
        
        return {
          reply,
          handoff: false,
          handoff_message: null,
        };
      }
      
      // No requestId - generic system error
      console.error(`[StudioConvo][rid:${rid}] ❌ No requestId available - cannot provide panel URL`);
      
      const systemError = getMessage(user.language || 'he', 'systemError', {});
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: systemError,
        handoff: false,
        handoff_message: null,
      };
    }
  }
  
  // Phase 2: If async is disabled, return simple acknowledgment
  // (Synchronous fallback path removed - worker handles all link production)
  console.log(`[StudioConvo][rid:${rid}] ℹ️  Async auto-links DISABLED - returning simple acknowledgment`);
  
  const ackMessage = getMessage(user.language || 'he', 'partReceivedNeutral', {});
  
  user.state = 'idle';
  await user.save();
  
  return {
    reply: ackMessage,
    handoff: false,
    handoff_message: null,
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
export async function handleStudioMessage(phone, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  
  try {
    console.log(`[StudioConvo][rid:${rid}] ============================================================`);
    console.log(`[StudioConvo][rid:${rid}] handleStudioMessage - ENTRY POINT`);
    console.log(`[StudioConvo][rid:${rid}] Processing message from ${phone}`);
    console.log(`[StudioConvo][rid:${rid}] Message text received: "${messageBody}"`);
    console.log(`[StudioConvo][rid:${rid}] Message length: ${messageBody ? messageBody.length : 'N/A'}`);
    console.log(`[StudioConvo][rid:${rid}] Message type: ${typeof messageBody}`);
    console.log(`[StudioConvo][rid:${rid}] ============================================================`);
    
    // Load or create user
    const user = await loadOrCreateUser(phone);
    
    console.log(`[StudioConvo][rid:${rid}] User loaded - phone: ${user.phone}`);
    console.log(`[StudioConvo][rid:${rid}] User current state: ${user.state}`);
    console.log(`[StudioConvo][rid:${rid}] User current mode: ${user.mode || 'bot'}`);
    console.log(`[StudioConvo][rid:${rid}] User lastPlate: ${user.lastPlate || 'none'}`);
    console.log(`[StudioConvo][rid:${rid}] User lastVehicle: ${user.lastVehicle ? JSON.stringify(user.lastVehicle) : 'none'}`);
    
    // Global reset command check: "חדש" or "New" (case-insensitive)
    // IMPORTANT: Check this BEFORE human mode, so users can reset from human mode
    const rawText = (messageBody || '').trim();
    const lower = rawText.toLowerCase();
    const isResetCommand = lower === 'new' || lower === 'חדש';
    
    if (isResetCommand) {
      console.log(`[StudioConvo][rid:${rid}] 🔄 Global reset command detected: "${rawText}"`);
      console.log(`[StudioConvo][rid:${rid}] Resetting user state from "${user.state}" to "idle"`);
      console.log(`[StudioConvo][rid:${rid}] Resetting user mode from "${user.mode}" to "bot"`);
      console.log(`[StudioConvo][rid:${rid}] Clearing lastPlate and lastVehicle`);
      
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
        console.log(`[StudioConvo][rid:${rid}] Open conversation found: ${openConversation._id}, routing to agent`);
        console.log(`[StudioConvo][rid:${rid}] 💬 Passing message to handleHumanModeMessage: "${messageBody}"`);
        
        const humanModeResponse = await handleHumanModeMessage(user, messageBody, requestId);
        
        console.log(`[StudioConvo][rid:${rid}] ✅ Human mode response - reply: "${humanModeResponse.reply}", handoff: ${humanModeResponse.handoff}, handoff_message: ${humanModeResponse.handoff_message ? 'present' : 'null'}`);
        
        return humanModeResponse;
      }
    }
    
    // Route to appropriate handler based on state
    console.log(`[StudioConvo][rid:${rid}] Routing to state handler: ${user.state}`);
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
        result = await handleAwaitingPartForSavedCar(user, messageBody, requestId);
        break;
      
      case 'awaiting_part_for_new_car':
        result = await handleAwaitingPartForNewCar(user, messageBody, requestId);
        break;
      
      default:
        console.warn(`[StudioConvo][rid:${rid}] Unknown state: ${user.state}, resetting to idle`);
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
    const rid = requestId ? shortId(requestId) : '????????';
    console.error(`[StudioConvo][rid:${rid}] Error in handleStudioMessage:`, error);
    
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

