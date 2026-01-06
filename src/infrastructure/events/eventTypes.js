export const CONVERSATION_UPDATED = 'conversation:updated';

export const DOMAIN_EVENTS_CHANNEL = 'domain:events';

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

