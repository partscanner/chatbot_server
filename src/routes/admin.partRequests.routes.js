import express from 'express';
import { listPartRequests, updatePartRequest } from '../controllers/admin.partRequests.controller.js';

const router = express.Router();

/**
 * Admin Part Requests Routes
 * 
 * All routes under /admin/part-requests
 * Protected by adminAuth middleware (applied at mount point in app.js)
 */

// GET /admin/part-requests - List part requests with filtering
router.get('/', listPartRequests);

// PATCH /admin/part-requests/:id - Update a part request
router.patch('/:id', updatePartRequest);

export default router;

