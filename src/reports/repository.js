import dayjs from 'dayjs';
import ConversationMessage from '../models/ConversationMessage.js';
import Conversation from '../models/Conversation.js';
import PartRequest from '../models/PartRequest.js';
import Message from '../models/Message.js';

/**
 * Parse optional from/to date strings into Date objects.
 * @param {string} [from] - Start date (YYYY-MM-DD)
 * @param {string} [to] - End date (YYYY-MM-DD)
 * @returns {{ start: Date|null, end: Date|null }}
 */
function parseRange(from, to) {
  const start = from ? dayjs(from).startOf('day').toDate() : null;
  const end = to ? dayjs(to).endOf('day').toDate() : null;
  return { start, end };
}

/**
 * Build a MongoDB date range filter.
 * @param {string} field - Field name
 * @param {{ start: Date|null, end: Date|null }} range
 * @returns {Object}
 */
function rangeMatch(field, range) {
  const { start, end } = range;
  if (!start && !end) return {};

  const condition = {};
  if (start) condition.$gte = start;
  if (end) condition.$lt = end;

  return { [field]: condition };
}

/**
 * Apply date range filter to a $match stage.
 * @param {Object} stageMatch
 * @param {string} field
 * @param {{ start: Date|null, end: Date|null }} range
 */
function applyRange(stageMatch, field, range) {
  const filter = rangeMatch(field, range);
  Object.assign(stageMatch, filter);
}

/**
 * Count distinct users who wrote (inbound messages).
 * Primary: ConversationMessage, Fallback: Message (legacy)
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<number>}
 */
export async function countDistinctUsersWhoWrote(params = {}) {
  const range = parseRange(params.from, params.to);

  // Primary source: ConversationMessage
  const match = { direction: 'inbound' };
  applyRange(match, 'createdAt', range);

  const result = await ConversationMessage.aggregate([
    { $match: match },
    { $group: { _id: '$userId' } },
    { $count: 'total' },
  ]);

  const count = result[0]?.total ?? 0;

  // Fallback to legacy Message if zero results
  if (count === 0) {
    const legacyMatch = { direction: 'inbound' };
    applyRange(legacyMatch, 'createdAt', range);

    const legacyResult = await Message.aggregate([
      { $match: legacyMatch },
      { $group: { _id: '$from' } },
      { $count: 'total' },
    ]);

    return legacyResult[0]?.total ?? 0;
  }

  return count;
}

/**
 * Count distinct users who reached human handoff.
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<number>}
 */
export async function countUsersReachedHumanHandoff(params = {}) {
  const range = parseRange(params.from, params.to);

  const match = {};
  applyRange(match, 'createdAt', range);

  const result = await Conversation.aggregate([
    { $match: match },
    { $group: { _id: '$userId' } },
    { $count: 'total' },
  ]);

  return result[0]?.total ?? 0;
}

/**
 * Count users with more than one inbound message.
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<number>}
 */
export async function countUsersWithMoreThanOneInbound(params = {}) {
  const range = parseRange(params.from, params.to);

  // Primary source: ConversationMessage
  const match = { direction: 'inbound' };
  applyRange(match, 'createdAt', range);

  const result = await ConversationMessage.aggregate([
    { $match: match },
    { $group: { _id: '$userId', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $count: 'total' },
  ]);

  const count = result[0]?.total ?? 0;

  // Fallback to legacy Message if zero results
  if (count === 0) {
    const legacyMatch = { direction: 'inbound' };
    applyRange(legacyMatch, 'createdAt', range);

    const legacyResult = await Message.aggregate([
      { $match: legacyMatch },
      { $group: { _id: '$from', count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'total' },
    ]);

    return legacyResult[0]?.total ?? 0;
  }

  return count;
}

/**
 * List vehicle/part pairs from PartRequest.
 * @param {{ from?: string, to?: string, limit?: number }} params
 * @returns {Promise<Array>}
 */
export async function listVehiclePartPairs(params = {}) {
  const range = parseRange(params.from, params.to);
  const limit = params.limit ?? 2000;

  const match = {};
  applyRange(match, 'createdAt', range);

  const results = await PartRequest.aggregate([
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $limit: limit },
    {
      $project: {
        _id: 0,
        plate: { $ifNull: ['$vehicle.plate', null] },
        vehicleMake: { $ifNull: ['$vehicle.make', null] },
        vehicleModel: { $ifNull: ['$vehicle.model', null] },
        year: { $ifNull: ['$vehicle.year', null] },
        partDescription: { $ifNull: ['$partDescription', null] },
        createdAt: 1,
      },
    },
  ]);

  return results;
}

/**
 * Count distinct users with workflowStatus 'won'.
 * @param {{ from?: string, to?: string, dateField?: 'createdAt'|'updatedAt' }} params
 * @returns {Promise<number>}
 */
export async function countUsersWithWonStatus(params = {}) {
  const range = parseRange(params.from, params.to);
  const dateField = params.dateField ?? 'updatedAt';

  const match = { workflowStatus: 'won' };
  applyRange(match, dateField, range);

  const result = await Conversation.aggregate([
    { $match: match },
    { $group: { _id: '$userId' } },
    { $count: 'total' },
  ]);

  return result[0]?.total ?? 0;
}

/**
 * Gather all report metrics in one call.
 * @param {{ from?: string, to?: string, dateField?: 'createdAt'|'updatedAt' }} params
 * @returns {Promise<Object>}
 */
export async function gatherAllMetrics(params = {}) {
  const [
    distinctUsersWhoWrote,
    reachedHumanHandoff,
    usersWithMoreThanOneInbound,
    vehiclePartPairs,
    usersWon,
  ] = await Promise.all([
    countDistinctUsersWhoWrote(params),
    countUsersReachedHumanHandoff(params),
    countUsersWithMoreThanOneInbound(params),
    listVehiclePartPairs(params),
    countUsersWithWonStatus({ ...params, dateField: params.dateField }),
  ]);

  return {
    distinctUsersWhoWrote,
    reachedHumanHandoff,
    usersWithMoreThanOneInbound,
    vehiclePartPairs,
    usersWon,
  };
}

