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

// Maps `make` → `manufacturer`, converts year to string for payload validator
function normalizeVehicleForEnqueue(vehicle, fallbackPlate = '') {
  let yearStr = '';
  if (vehicle.year) {
    yearStr = typeof vehicle.year === 'number' 
      ? String(vehicle.year) 
      : String(vehicle.year).trim();
  }
  
  const normalized = {
    plate: vehicle.plate || fallbackPlate || '',
    manufacturer: vehicle.manufacturer || vehicle.make || '',
    year: yearStr,
    model: vehicle.model || '',
    color: vehicle.color || '',
    kinui_mishari: vehicle.kinui_mishari || ''
  };
  
  return normalized;
}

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

function withRestartHint(text, lng = 'he') {
  const hint = getMessage(lng, 'restartHint', {});
  return `${text}\n\n${hint}`;
}

export async function loadOrCreateUser(phone, userModel = User) {
  let user = await userModel.findOne({ phone });
  
  if (!user) {
    console.log(`📝 [StudioConvo] Creating new user: ${phone}`);
    user = await userModel.create({
      phone,
      language: 'he',
      state: 'idle'
    });
  }
  
  return user;
}

export function extractPlateFromText(text) {
  console.log(`[PlateDebug] 🔍 extractPlateFromText called`);
  console.log(`[PlateDebug] 📝 Raw text input: "${text}"`);
  console.log(`[PlateDebug] 📝 Text type: ${typeof text}`);
  console.log(`[PlateDebug] 📝 Text length: ${text ? text.length : 'N/A'}`);
  
  if (!text || typeof text !== 'string') {
    console.log(`[PlateDebug] ❌ Invalid input (null or not string)`);
    return null;
  }
  
  const digitsOnly = text.replace(/\D/g, '');
  console.log(`[PlateDebug] 🔢 Digits only: "${digitsOnly}"`);
  console.log(`[PlateDebug] 🔢 Digits length: ${digitsOnly.length}`);
  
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

function buildVehicleDetailsBlock(vehicle, language = 'he') {
  const { plate, make, model, year, color } = vehicle || {};
  const lines = [];
  
  lines.push(getMessage(language, 'savedVehicleHeader'));
  
  if (make || model) {
    const vehicleName = [make, model].filter(Boolean).join(' ');
    lines.push(`   ${vehicleName}`);
  }
  
  if (year) {
    lines.push(`${getMessage(language, 'vehicleYearLabel')} ${year}`);
  }
  
  if (color) {
    lines.push(`${getMessage(language, 'vehicleColorLabel')} ${color}`);
  }
  
  if (plate) {
    lines.push(`${getMessage(language, 'vehiclePlateLabel')} ${plate}`);
  }
  
  return lines.join('\n');
}

export async function handleIdle(user, messageBody, vehicleService = fetchVehicleByPlate) {
  console.log(`[StudioConvo] handleIdle - user: ${user.phone}`);
  console.log(`[StudioConvo] handleIdle - incoming message: "${messageBody}"`);
  
  if (user.lastVehicle && user.lastPlate) {
    console.log(`[StudioConvo] User has saved vehicle: ${user.lastPlate}`);
    
    const detailsBlock = buildVehicleDetailsBlock(user.lastVehicle, user.language || 'he');
    const reply = getMessage(user.language || 'he', 'savedVehicleMenu', { detailsBlock });
    
    user.state = 'menu_for_saved_car';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  // No saved vehicle - check if the incoming message is a plate
  console.log(`[StudioConvo] No saved vehicle, checking if message is a valid plate...`);
  
  const plate = extractPlateFromText(messageBody);
  
  if (plate) {
    console.log(`[StudioConvo] handleIdle - Valid plate detected in idle state: ${plate}`);
    console.log(`[StudioConvo] handleIdle - Processing plate immediately (no need to ask for plate)`);
    
    const { found, vehicle } = await vehicleService(plate);
    
    console.log(`[StudioConvo] handleIdle - Gov API returned - found: ${found}`);
    
    // Check if vehicle was found
    if (!found) {
      console.log(`[StudioConvo] handleIdle - Plate not found in gov API: ${plate}`);
      
      const reply = getMessage(user.language || 'he', 'plateNotFoundRetry', {});
      
      user.state = 'awaiting_plate';
      await user.save();
      
      return {
        reply,
        handoff: false,
        handoff_message: null
      };
    }
    
    console.log(`[StudioConvo] handleIdle - Vehicle resolved successfully for plate ${plate}`);
    console.log(`[StudioConvo] handleIdle - Vehicle: ${vehicle.make} ${vehicle.model}`);
    
    user.lastPlate = plate;
    user.lastVehicle = {
      plate,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      color: vehicle.color
    };
    
    // Backward compat: also update vehicles array
    user.upsertVehicle({
      plate,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.year,
      color: vehicle.color,
      isActiveData: false // fetchVehicleByPlate doesn't track source yet
    });
    
    user.state = 'awaiting_part_for_new_car';
    await user.save();
    
    const detailsBlock = buildVehicleDetailsBlock(user.lastVehicle, user.language || 'he');
    const vehicleFoundMsg = getMessage(user.language || 'he', 'vehicleFound', { detailsBlock });
    
    return {
      reply: vehicleFoundMsg,
      handoff: false,
      handoff_message: null,
      skipRestartHint: true
    };
  }
  
  // Not a valid plate - ask for plate
  console.log(`[StudioConvo] handleIdle - No saved vehicle and message is not a valid plate, asking for plate`);
  
  const reply = getMessage(user.language || 'he', 'welcome', {});
  
  user.state = 'awaiting_plate';
  await user.save();
  
  return {
    reply,
    handoff: false,
    handoff_message: null
  };
}

export async function handleMenuForSavedCar(user, messageBody) {
  console.log(`[StudioConvo] handleMenuForSavedCar - user: ${user.phone}, message: "${messageBody}"`);
  
  const normalizedInput = messageBody.trim();
  
  if (normalizedInput === '1') {
    console.log(`[StudioConvo] User chose option 1: search parts for saved car`);
    
    const reply = getMessage(user.language || 'he', 'askPartForSavedCar', {});
    
    user.state = 'awaiting_part_for_saved_car';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  } else if (normalizedInput === '2') {
    console.log(`[StudioConvo] User chose option 2: search for new car`);
    
    const reply = getMessage(user.language || 'he', 'welcome', {});
    
    user.state = 'awaiting_plate';
    await user.save();
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  } else {
    console.log(`[StudioConvo] Invalid menu choice: "${normalizedInput}"`);
    
    const reply = getMessage(user.language || 'he', 'menuInvalidChoice', {});
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
}

export async function handleAwaitingPlate(user, messageBody) {
  console.log(`[StudioConvo] ========================================`);
  console.log(`[StudioConvo] handleAwaitingPlate - START`);
  console.log(`[StudioConvo] handleAwaitingPlate - user: ${user.phone}`);
  console.log(`[StudioConvo] handleAwaitingPlate - incoming text: "${messageBody}"`);
  console.log(`[StudioConvo] handleAwaitingPlate - text length: ${messageBody ? messageBody.length : 'N/A'}`);
  console.log(`[StudioConvo] handleAwaitingPlate - text type: ${typeof messageBody}`);
  console.log(`[StudioConvo] ========================================`);
  
  const plate = extractPlateFromText(messageBody);
  
  console.log(`[StudioConvo] handleAwaitingPlate - extracted plate result: ${plate}`);
  
  if (!plate) {
    console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: invalid plate format, asking user to retry`);
    console.log(`[StudioConvo] handleAwaitingPlate - original message was: "${messageBody}"`);
    
    const reply = getMessage(user.language || 'he', 'invalidPlateRetry', {});
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] handleAwaitingPlate - Valid plate extracted: ${plate}, calling gov API...`);
  
  const { found, vehicle } = await fetchVehicleByPlate(plate);
  
  console.log(`[StudioConvo] handleAwaitingPlate - Gov API returned - found: ${found}`);
  
  if (!found) {
    console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: plate not found in gov API, asking user to retry`);
    console.log(`[StudioConvo] handleAwaitingPlate - plate was: ${plate}`);
    
    const reply = getMessage(user.language || 'he', 'plateNotFoundRetry', {});
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo] handleAwaitingPlate - BRANCH: vehicle resolved successfully for plate ${plate}`);
  console.log(`[StudioConvo] handleAwaitingPlate - Vehicle: ${vehicle.make} ${vehicle.model}`);
  
  user.lastPlate = plate;
  user.lastVehicle = {
    plate,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year,
    color: vehicle.color
  };
  
  // Backward compat: also update vehicles array
  user.upsertVehicle({
    plate,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year,
    color: vehicle.color,
    isActiveData: false  // fetchVehicleByPlate doesn't track source yet
  });
  
  user.state = 'awaiting_part_for_new_car';
  await user.save();
  
  const detailsBlock = buildVehicleDetailsBlock(user.lastVehicle, user.language || 'he');
  const vehicleFoundMsg = getMessage(user.language || 'he', 'vehicleFound', { detailsBlock });
  
  return {
    reply: vehicleFoundMsg,
    handoff: false,
    handoff_message: null,
    skipRestartHint: true
  };
}

export async function handleAwaitingPartForSavedCar(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  console.log(`[StudioConvo][rid:${rid}] handleAwaitingPartForSavedCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo][rid:${rid}] Empty part description`);
    
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo][rid:${rid}] Part description received: "${partDescription}"`);
  
  if (config.autoLinks.asyncEnabled) {
    console.log(`[StudioConvo][rid:${rid}] 🚀 Async auto-links ENABLED - enqueueing job`);
    
    try {
      const rawVehicle = user.lastVehicle || {};
      const vehicle = normalizeVehicleForEnqueue(rawVehicle, user.lastPlate);
      
      // Manufacturer required by AutoLinksRequest schema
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
      
      const enqueueResult = await enqueueAutoLinksSend({
        userId: user._id.toString(),
        userPhone: user.phone,
        plate: vehicle.plate,
        partDescription,
        vehicle,
        language: user.language || 'he',
        webhookRequestId: requestId,
      });
      
      console.log(`[StudioConvo][rid:${rid}] ✅ Job enqueued: ${enqueueResult.jobId}`);
      console.log(`[StudioConvo][rid:${rid}] ✅ RequestId: ${enqueueResult.requestId}`);
      
      const processingMessage = getMessage(
        user.language || 'he',
        'partRequestAck',
        {}
      );
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: processingMessage,
        handoff: false,
        handoff_message: null,
        skipRestartHint: true
      };
    } catch (err) {
      console.error(`[StudioConvo][rid:${rid}] ❌ Failed to enqueue job: ${err.message}`);
      
      if (err instanceof EnqueueError) {
        console.error(`[StudioConvo][rid:${rid}] ⚠️  EnqueueError: code=${err.code}, requestId=${err.requestId || 'none'}`);
      }
      
      const retryMessage = getMessage(user.language || 'he', 'enqueueFailedRetry', {});
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: retryMessage,
        handoff: false,
        handoff_message: null,
      };
    }
  }
  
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

export async function handleAwaitingPartForNewCar(user, messageBody, requestId = null) {
  const rid = requestId ? shortId(requestId) : '????????';
  console.log(`[StudioConvo][rid:${rid}] handleAwaitingPartForNewCar - user: ${user.phone}`);
  
  const partDescription = messageBody.trim();
  
  if (!partDescription || partDescription.length === 0) {
    console.log(`[StudioConvo][rid:${rid}] Empty part description`);
    
    const reply = getMessage(user.language || 'he', 'partDescriptionEmpty', {});
    
    return {
      reply,
      handoff: false,
      handoff_message: null
    };
  }
  
  console.log(`[StudioConvo][rid:${rid}] Part description received: "${partDescription}"`);
  
  if (config.autoLinks.asyncEnabled) {
    console.log(`[StudioConvo][rid:${rid}] 🚀 Async auto-links ENABLED - enqueueing job`);
    
    try {
      const rawVehicle = user.lastVehicle || {};
      const vehicle = normalizeVehicleForEnqueue(rawVehicle, user.lastPlate);
      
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
      
      const enqueueResult = await enqueueAutoLinksSend({
        userId: user._id.toString(),
        userPhone: user.phone,
        plate: vehicle.plate,
        partDescription,
        vehicle,
        language: user.language || 'he',
        webhookRequestId: requestId,
      });
      
      console.log(`[StudioConvo][rid:${rid}] ✅ Job enqueued: ${enqueueResult.jobId}`);
      console.log(`[StudioConvo][rid:${rid}] ✅ RequestId: ${enqueueResult.requestId}`);
      
      const processingMessage = getMessage(
        user.language || 'he',
        'partRequestAck',
        {}
      );
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: processingMessage,
        handoff: false,
        handoff_message: null,
        skipRestartHint: true
      };
    } catch (err) {
      console.error(`[StudioConvo][rid:${rid}] ❌ Failed to enqueue job: ${err.message}`);
      
      if (err instanceof EnqueueError) {
        console.error(`[StudioConvo][rid:${rid}] ⚠️  EnqueueError: code=${err.code}, requestId=${err.requestId || 'none'}`);
      }
      
      const retryMessage = getMessage(user.language || 'he', 'enqueueFailedRetry', {});
      
      user.state = 'idle';
      await user.save();
      
      return {
        reply: retryMessage,
        handoff: false,
        handoff_message: null,
      };
    }
  }
  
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

export async function handleStudioMessage(phone, messageBody, requestId = null, options = {}) {
  const { vehicleService = fetchVehicleByPlate, userModel = User } = options;
  const rid = requestId ? shortId(requestId) : '????????';
  const startTime = Date.now();
  
  try {
    console.log(`[StudioConvo][rid:${rid}] ============================================================`);
    console.log(`[StudioConvo][rid:${rid}] handleStudioMessage - ENTRY POINT`);
    console.log(`[StudioConvo][rid:${rid}] Processing message from ${phone}`);
    console.log(`[StudioConvo][rid:${rid}] Message text received: "${messageBody}"`);
    console.log(`[StudioConvo][rid:${rid}] Message length: ${messageBody ? messageBody.length : 'N/A'}`);
    console.log(`[StudioConvo][rid:${rid}] Message type: ${typeof messageBody}`);
    console.log(`[StudioConvo][rid:${rid}] ============================================================`);
    
    const beforeLoadUser = Date.now();
    const user = await loadOrCreateUser(phone, userModel);
    const afterLoadUser = Date.now();
    console.log(`[PERF][rid:${rid}] loadOrCreateUser: ${afterLoadUser - beforeLoadUser}ms`);
    
    console.log(`[StudioConvo][rid:${rid}] User loaded - phone: ${user.phone}`);
    console.log(`[StudioConvo][rid:${rid}] User current state: ${user.state}`);
    console.log(`[StudioConvo][rid:${rid}] User current mode: ${user.mode || 'bot'}`);
    console.log(`[StudioConvo][rid:${rid}] User lastPlate: ${user.lastPlate || 'none'}`);
    console.log(`[StudioConvo][rid:${rid}] User lastVehicle: ${user.lastVehicle ? JSON.stringify(user.lastVehicle) : 'none'}`);
    
    // Check reset command before human mode, so users can reset from human mode
    const rawText = (messageBody || '').trim();
    const lower = rawText.toLowerCase();
    const isResetCommand = lower === 'new' || lower === 'חדש';
    
    if (isResetCommand) {
      console.log(`[StudioConvo][rid:${rid}] 🔄 Global reset command detected: "${rawText}"`);
      console.log(`[StudioConvo][rid:${rid}] Resetting user state from "${user.state}" to "idle"`);
      console.log(`[StudioConvo][rid:${rid}] Resetting user mode from "${user.mode}" to "bot"`);
      console.log(`[StudioConvo][rid:${rid}] Clearing lastPlate and lastVehicle`);
      
      user.state = 'idle';
      user.mode = 'bot';
      user.lastPlate = null;
      user.lastVehicle = null;
      await user.save();
      
      const welcomeReply = getMessage(user.language || 'he', 'welcome', {});
      
      return {
        reply: withRestartHint(welcomeReply, user.language || 'he'),
        handoff: false,
        handoff_message: null
      };
    }
    
    if (user.mode === 'human') {
      console.log(`[StudioConvo] 👤 User is in HUMAN mode, checking for open conversation`);
      
      const Conversation = (await import('../models/Conversation.js')).default;
      const openConversation = await Conversation.findOne({
        userId: user._id,
        status: 'open'
      });

      if (!openConversation) {
        console.warn(`[StudioConvo] ⚠️  User in HUMAN mode but no open conversation found. Auto-resetting to BOT mode.`);
        console.warn(`[StudioConvo] userId=${user._id}, phone=${user.phone}`);
        
        user.mode = 'bot';
        user.state = 'idle';
        user.partDescription = null;
        await user.save();
        
        console.log(`[StudioConvo] ✅ User auto-reset to bot mode, continuing with bot flow`);
      } else {
        console.log(`[StudioConvo][rid:${rid}] Open conversation found: ${openConversation._id}, routing to agent`);
        console.log(`[StudioConvo][rid:${rid}] 💬 Passing message to handleHumanModeMessage: "${messageBody}"`);
        
        const humanModeResponse = await handleHumanModeMessage(user, messageBody, requestId);
        
        console.log(`[StudioConvo][rid:${rid}] ✅ Human mode response - reply: "${humanModeResponse.reply}", handoff: ${humanModeResponse.handoff}, handoff_message: ${humanModeResponse.handoff_message ? 'present' : 'null'}`);
        
        return humanModeResponse;
      }
    }
    
    console.log(`[StudioConvo][rid:${rid}] Routing to state handler: ${user.state}`);
    let result;
    const beforeStateHandler = Date.now();
    
    switch (user.state) {
      case 'idle':
        result = await handleIdle(user, messageBody, vehicleService);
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
        result = await handleIdle(user, messageBody, vehicleService);
        break;
    }
    
    const afterStateHandler = Date.now();
    console.log(`[PERF][rid:${rid}] state handler '${user.state}': ${afterStateHandler - beforeStateHandler}ms`);
    
    // Don't append restart hint to messages that have it built-in or need exact formatting
    if (!result.handoff && !result.skipRestartHint) {
      result.reply = withRestartHint(result.reply, user.language || 'he');
    }
    
    const endTime = Date.now();
    const totalDuration = endTime - startTime;
    console.log(`[PERF][rid:${rid}] TOTAL handleStudioMessage: ${totalDuration}ms`);
    
    return result;
    
  } catch (error) {
    const rid = requestId ? shortId(requestId) : '????????';
    console.error(`[StudioConvo][rid:${rid}] Error in handleStudioMessage:`, error);
    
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
