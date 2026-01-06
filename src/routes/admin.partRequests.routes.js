import express from 'express';
import { listPartRequests, updatePartRequest } from '../controllers/admin.partRequests.controller.js';

const router = express.Router();

router.get('/', listPartRequests);
router.patch('/:id', updatePartRequest);

export default router;
