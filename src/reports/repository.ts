import { parseRange, rangeMatch, type DateRange } from '../utils/dates.js';
import { ConversationMessage } from './models/ConversationMessage.js';
import { Conversation } from './models/Conversation.js';
import { PartRequest } from './models/PartRequest.js';
import { Message } from './models/Message.js';

const LOG_PREFIX = '[REPO]';

export interface DateRangeParams {
  from?: string;
  to?: string;
}

export interface VehiclePartPair {
  plate: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  year: number | null;
  partDescription: string | null;
  createdAt: Date;
}

/**
 * Check if conversation lookup is enabled via environment.
 */
function isConvLookupEnabled(): boolean {
  const val = process.env.PR_LOOKUP_CONV;
  return val === 'true' || val === '1';
}

/**
 * Apply date range filter to a $match stage.
 * Modifies the match object in place.
 */
function applyRange(
  stageMatch: Record<string, unknown>,
  field: string,
  range: DateRange
): void {
  const filter = rangeMatch(field, range);
  Object.assign(stageMatch, filter);
}

/**
 * Count distinct users who wrote (inbound messages).
 * Primary: ConversationMessage, Fallback: Message (legacy)
 */
export async function countDistinctUsersWhoWrote(
  params: DateRangeParams
): Promise<number> {
  const range = parseRange(params.from, params.to);

  // Primary source: ConversationMessage
  const match: Record<string, unknown> = { direction: 'inbound' };
  applyRange(match, 'createdAt', range);

  const result = await ConversationMessage.aggregate([
    { $match: match },
    { $group: { _id: '$userId' } },
    { $count: 'total' },
  ]);

  const count = result[0]?.total ?? 0;

  // Fallback to legacy Message if zero results
  if (count === 0) {
    const legacyMatch: Record<string, unknown> = { direction: 'inbound' };
    applyRange(legacyMatch, 'createdAt', range);

    const legacyResult = await Message.aggregate([
      { $match: legacyMatch },
      { $group: { _id: '$userPhone' } },
      { $count: 'total' },
    ]);

    return legacyResult[0]?.total ?? 0;
  }

  return count;
}

/**
 * Count distinct users who reached human handoff.
 * Source: Conversation (creation implies handoff)
 */
export async function countUsersReachedHumanHandoff(
  params: DateRangeParams
): Promise<number> {
  const range = parseRange(params.from, params.to);

  const match: Record<string, unknown> = {};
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
 * Primary: ConversationMessage, Fallback: Message (legacy)
 */
export async function countUsersWithMoreThanOneInbound(
  params: DateRangeParams
): Promise<number> {
  const range = parseRange(params.from, params.to);

  // Primary source: ConversationMessage
  const match: Record<string, unknown> = { direction: 'inbound' };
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
    const legacyMatch: Record<string, unknown> = { direction: 'inbound' };
    applyRange(legacyMatch, 'createdAt', range);

    const legacyResult = await Message.aggregate([
      { $match: legacyMatch },
      { $group: { _id: '$userPhone', count: { $sum: 1 } } },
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
 */
export async function listVehiclePartPairs(
  params: DateRangeParams & { limit?: number }
): Promise<VehiclePartPair[]> {
  const range = parseRange(params.from, params.to);
  const limit = params.limit ?? 2000;
  const lookupConv = isConvLookupEnabled();

  const match: Record<string, unknown> = {};
  applyRange(match, 'createdAt', range);

  // Build aggregation pipeline
  const pipeline: Record<string, unknown>[] = [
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

export interface CountWonParams extends DateRangeParams {
  dateField?: 'createdAt' | 'updatedAt';
}

/**
 * Count distinct users with workflowStatus 'won'.
 * Configurable to use createdAt or updatedAt for date filtering.
 */
export async function countUsersWithWonStatus(
  params: CountWonParams
): Promise<number> {
  const range = parseRange(params.from, params.to);
  const dateField = params.dateField ?? 'updatedAt';

  const match: Record<string, unknown> = { workflowStatus: 'won' };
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
 */
export async function gatherAllMetrics(
  params: DateRangeParams & { dateField?: 'createdAt' | 'updatedAt' }
): Promise<{
  distinctUsersWhoWrote: number;
  reachedHumanHandoff: number;
  usersWithMoreThanOneInbound: number;
  vehiclePartPairs: VehiclePartPair[];
  usersWon: number;
}> {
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
