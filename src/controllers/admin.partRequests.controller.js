import PartRequest from '../models/PartRequest.js';
import mongoose from 'mongoose';

/**
 * Admin Part Requests Controller
 * 
 * Handles admin API endpoints for managing part requests.
 * Phase 5: Support Dashboard & Admin API
 */

/**
 * Maps a PartRequest document to a DTO for admin API responses.
 * Controls which fields are exposed to the admin API.
 */
function mapPartRequestToAdminDTO(partRequest) {
  return {
    _id: partRequest._id,
    user: partRequest.user,
    session: partRequest.session,
    vehicle: partRequest.vehicle,
    partDescription: partRequest.partDescription,
    origin: partRequest.origin,
    status: partRequest.status,
    internalNotes: partRequest.internalNotes,
    followUpAt: partRequest.followUpAt,
    lastBotInteractionAt: partRequest.lastBotInteractionAt,
    lastUserMessageAt: partRequest.lastUserMessageAt,
    lastSupportMessageAt: partRequest.lastSupportMessageAt,
    hasUnreadAfterBot: partRequest.hasUnreadAfterBot,
    assignedTo: partRequest.assignedTo,
    createdAt: partRequest.createdAt,
    updatedAt: partRequest.updatedAt
  };
}

/**
 * GET /admin/part-requests
 * 
 * Lists part requests with filtering and pagination.
 * 
 * Query params:
 * - status: comma-separated list of statuses
 * - hasUnreadAfterBot: "true" or "false"
 * - followUpDue: "true" to filter by followUpAt <= now
 * - createdFrom: ISO date string
 * - createdTo: ISO date string
 * - assignedTo: string filter
 * - page: page number (default 1)
 * - limit: items per page (default 20, max 100)
 */
export async function listPartRequests(req, res) {
  try {
    console.log(`📋 [AdminAPI] GET /admin/part-requests`, req.query);

    // Parse query params
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    // Build MongoDB query
    const query = {};

    // Filter by status
    if (req.query.status) {
      const statuses = req.query.status.split(',').map(s => s.trim()).filter(Boolean);
      const validStatuses = statuses.filter(s => 
        ['pending', 'in_progress', 'completed', 'cancelled'].includes(s)
      );
      if (validStatuses.length > 0) {
        query.status = { $in: validStatuses };
      }
    }

    // Filter by hasUnreadAfterBot
    if (req.query.hasUnreadAfterBot === 'true') {
      query.hasUnreadAfterBot = true;
    } else if (req.query.hasUnreadAfterBot === 'false') {
      query.hasUnreadAfterBot = false;
    }

    // Filter by follow-up due
    if (req.query.followUpDue === 'true') {
      query.followUpAt = {
        $ne: null,
        $lte: new Date()
      };
    }

    // Filter by createdAt range
    if (req.query.createdFrom || req.query.createdTo) {
      query.createdAt = {};
      if (req.query.createdFrom) {
        const fromDate = new Date(req.query.createdFrom);
        if (!isNaN(fromDate.getTime())) {
          query.createdAt.$gte = fromDate;
        }
      }
      if (req.query.createdTo) {
        const toDate = new Date(req.query.createdTo);
        if (!isNaN(toDate.getTime())) {
          query.createdAt.$lte = toDate;
        }
      }
    }

    // Filter by assignedTo
    if (req.query.assignedTo) {
      query.assignedTo = req.query.assignedTo;
    }

    // Execute query with pagination
    const [items, total] = await Promise.all([
      PartRequest
        .find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      PartRequest.countDocuments(query)
    ]);

    const totalPages = Math.ceil(total / limit);

    console.log(`✅ [AdminAPI] Found ${items.length} part requests (page ${page}/${totalPages}, total: ${total})`);

    res.json({
      items: items.map(mapPartRequestToAdminDTO),
      page,
      limit,
      total,
      totalPages
    });

  } catch (error) {
    console.error(`❌ [AdminAPI] Error listing part requests:`, error.message);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to retrieve part requests'
    });
  }
}

/**
 * PATCH /admin/part-requests/:id
 * 
 * Updates a part request.
 * 
 * Allowed fields in body:
 * - status: 'pending' | 'in_progress' | 'completed' | 'cancelled'
 * - followUpAt: ISO date string or null
 * - hasUnreadAfterBot: boolean
 * - internalNotes: string
 * - assignedTo: string or null
 */
export async function updatePartRequest(req, res) {
  try {
    const { id } = req.params;

    console.log(`📝 [AdminAPI] PATCH /admin/part-requests/${id}`, req.body);

    // Validate ID format
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid PartRequest ID format'
      });
    }

    // Find the part request
    const partRequest = await PartRequest.findById(id);

    if (!partRequest) {
      return res.status(404).json({
        error: 'Not Found',
        message: 'PartRequest not found'
      });
    }

    // Update allowed fields
    const allowedFields = ['status', 'followUpAt', 'hasUnreadAfterBot', 'internalNotes', 'assignedTo'];
    let hasChanges = false;

    for (const field of allowedFields) {
      if (req.body.hasOwnProperty(field)) {
        const value = req.body[field];

        // Validate status enum
        if (field === 'status') {
          if (!['pending', 'in_progress', 'completed', 'cancelled'].includes(value)) {
            return res.status(400).json({
              error: 'Bad Request',
              message: `Invalid status: ${value}`
            });
          }
        }

        // Validate followUpAt date
        if (field === 'followUpAt' && value !== null) {
          const date = new Date(value);
          if (isNaN(date.getTime())) {
            return res.status(400).json({
              error: 'Bad Request',
              message: 'Invalid followUpAt date format'
            });
          }
          partRequest[field] = date;
          hasChanges = true;
          continue;
        }

        // Validate hasUnreadAfterBot boolean
        if (field === 'hasUnreadAfterBot' && typeof value !== 'boolean') {
          return res.status(400).json({
            error: 'Bad Request',
            message: 'hasUnreadAfterBot must be a boolean'
          });
        }

        partRequest[field] = value;
        hasChanges = true;
      }
    }

    if (!hasChanges) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'No valid fields provided for update'
      });
    }

    // Automatically update lastSupportMessageAt when support makes changes
    partRequest.lastSupportMessageAt = new Date();

    await partRequest.save();

    console.log(`✅ [AdminAPI] Updated PartRequest ${id}`);

    res.json(mapPartRequestToAdminDTO(partRequest));

  } catch (error) {
    console.error(`❌ [AdminAPI] Error updating part request ${req.params.id}:`, error.message);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to update part request'
    });
  }
}

export default {
  listPartRequests,
  updatePartRequest
};

