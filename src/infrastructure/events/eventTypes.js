/**
 * Domain Event Types
 * 
 * Phase 3: Redis Pub/Sub domain events for worker → web server communication
 * 
 * Events are published by workers to Redis Pub/Sub and consumed by the web server
 * to emit Socket.IO updates to the agent dashboard.
 * 
 * This decouples the worker from the web server's Socket.IO instance, enabling
 * them to run as separate processes/services.
 */

/**
 * Event: Conversation Updated
 * 
 * Published when a conversation state changes (e.g., worker completes job).
 * Web server subscribes and emits Socket.IO event to agent dashboard.
 */
export const CONVERSATION_UPDATED = 'conversation:updated';

/**
 * Redis Pub/Sub channel name
 * 
 * All domain events are published to this channel.
 * The event payload includes the eventType to distinguish different events.
 */
export const DOMAIN_EVENTS_CHANNEL = 'domain:events';

/**
 * Event Payload Contract
 * 
 * All events must conform to this structure:
 * 
 * @typedef {Object} DomainEvent
 * @property {string} eventType - Event type constant (e.g., CONVERSATION_UPDATED)
 * @property {string} conversationId - Conversation MongoDB ObjectId (string)
 * @property {string} [userId] - User MongoDB ObjectId (optional, for filtering)
 * @property {string} [jobId] - BullMQ job ID (optional, for tracing)
 * @property {number} timestamp - Unix timestamp (milliseconds)
 * @property {Object} data - Event-specific data
 * 
 * Example (CONVERSATION_UPDATED):
 * {
 *   eventType: 'conversation:updated',
 *   conversationId: '676f1234567890abcdef1234',
 *   userId: '676f1234567890abcdef5678',
 *   jobId: 'autolinks:abc123',
 *   timestamp: 1703712000000,
 *   data: {
 *     status: 'success_with_results',
 *     resultsCount: 3,
 *     messageId: 'SM1234567890abcdef',
 *     persistedMessageId: '676f1234567890abcdef9999',
 *     preHandoff: {
 *       status: 'success_with_results',
 *       results: [...],
 *       errorCode: null
 *     }
 *   }
 * }
 */

/**
 * Validate event payload structure
 * 
 * @param {DomainEvent} event - Event to validate
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateEventPayload(event) {
  const errors = [];
  
  if (!event) {
    errors.push('Event is null or undefined');
    return { valid: false, errors };
  }
  
  if (typeof event !== 'object') {
    errors.push('Event must be an object');
    return { valid: false, errors };
  }
  
  // Required fields
  if (!event.eventType || typeof event.eventType !== 'string') {
    errors.push('eventType must be a non-empty string');
  }
  
  if (!event.conversationId || typeof event.conversationId !== 'string') {
    errors.push('conversationId must be a non-empty string');
  }
  
  if (!event.timestamp || typeof event.timestamp !== 'number') {
    errors.push('timestamp must be a number');
  }
  
  if (!event.data || typeof event.data !== 'object') {
    errors.push('data must be an object');
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Create a CONVERSATION_UPDATED event payload
 * 
 * @param {Object} params
 * @param {string} params.conversationId - Conversation ID
 * @param {string} [params.userId] - User ID
 * @param {string} [params.jobId] - Job ID
 * @param {Object} params.preHandoffResult - Pre-handoff result object
 * @param {string} [params.messageId] - Provider message ID
 * @param {string} [params.persistedMessageId] - MongoDB message ID
 * @returns {DomainEvent}
 */
export function createConversationUpdatedEvent({
  conversationId,
  userId = null,
  jobId = null,
  preHandoffResult,
  messageId = null,
  persistedMessageId = null
}) {
  return {
    eventType: CONVERSATION_UPDATED,
    conversationId,
    userId,
    jobId,
    timestamp: Date.now(),
    data: {
      status: preHandoffResult.status,
      resultsCount: preHandoffResult.results?.length || 0,
      messageId,
      persistedMessageId,
      preHandoff: {
        status: preHandoffResult.status,
        results: preHandoffResult.results || [],
        errorCode: preHandoffResult.errorCode || null,
        errorMessage: preHandoffResult.errorMessage || null
      }
    }
  };
}

