import dayjs from 'dayjs';
import ConversationMessage from '../models/ConversationMessage.js';
import Conversation from '../models/Conversation.js';
import PartRequest from '../models/PartRequest.js';
import Message from '../models/Message.js';

const LOG_PREFIX = '[REPO]';

/**
 * Check if conversation lookup is enabled via environment.
 */
function isConvLookupEnabled() {
  const val = process.env.PR_LOOKUP_CONV;
  return val === 'true' || val === '1';
}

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
 * Coalesces plate from: $plate → $vehicle.plate → (optional) Conversation.plate
 * @param {{ from?: string, to?: string, limit?: number }} params
 * @returns {Promise<Array>}
 */
export async function listVehiclePartPairs(params = {}) {
  const range = parseRange(params.from, params.to);
  const limit = params.limit ?? 2000;
  const lookupConv = isConvLookupEnabled();

  const match = {};
  applyRange(match, 'createdAt', range);

  // Build aggregation pipeline
  const pipeline = [
    { $match: match },
    { $sort: { createdAt: -1 } },
    { $limit: limit },
  ];

  if (lookupConv) {
    console.log(`${LOG_PREFIX} Conversation lookup enabled for plate enrichment`);

    // Add userId field for lookup if not present
    pipeline.push({
      $addFields: {
        _prPlate: {
          $ifNull: [
            '$plate',
            { $ifNull: ['$vehicle.plate', null] },
          ],
        },
        _prCreatedAt: '$createdAt',
        _userId: '$userId',
      },
    });

    // Lookup conversations by userId within ±7 days of PartRequest
    pipeline.push({
      $lookup: {
        from: 'conversations',
        let: {
          userId: '$_userId',
          prDate: '$_prCreatedAt',
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$userId', '$$userId'] },
                  {
                    $gte: [
                      '$createdAt',
                      { $subtract: ['$$prDate', 7 * 24 * 60 * 60 * 1000] },
                    ],
                  },
                  {
                    $lte: [
                      '$createdAt',
                      { $add: ['$$prDate', 7 * 24 * 60 * 60 * 1000] },
                    ],
                  },
                ],
              },
            },
          },
          { $sort: { createdAt: -1 } },
          { $limit: 1 },
          { $project: { plate: 1 } },
        ],
        as: '_convMatch',
      },
    });

    // Coalesce plate: PR.plate → PR.vehicle.plate → Conversation.plate
    pipeline.push({
      $project: {
        _id: 0,
        plate: {
          $ifNull: [
            '$_prPlate',
            { $ifNull: [{ $first: '$_convMatch.plate' }, null] },
          ],
        },
        vehicleMake: { $ifNull: ['$vehicle.make', null] },
        vehicleModel: { $ifNull: ['$vehicle.model', null] },
        year: { $ifNull: ['$vehicle.year', null] },
        partDescription: { $ifNull: ['$partDescription', null] },
        createdAt: 1,
      },
    });
  } else {
    // Simple coalesce without conversation lookup
    pipeline.push({
      $project: {
        _id: 0,
        plate: {
          $ifNull: [
            '$plate',
            { $ifNull: ['$vehicle.plate', null] },
          ],
        },
        vehicleMake: { $ifNull: ['$vehicle.make', null] },
        vehicleModel: { $ifNull: ['$vehicle.model', null] },
        year: { $ifNull: ['$vehicle.year', null] },
        partDescription: { $ifNull: ['$partDescription', null] },
        createdAt: 1,
      },
    });
  }

  const results = await PartRequest.aggregate(pipeline);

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
