import { Router } from 'express';
import { sendHumanReply, getConversationHistory } from '../controllers/human.reply.controller.js';
import { adminAuth } from '../middleware/adminAuth.js';

const router = Router();

router.post('/reply', adminAuth, sendHumanReply);
router.get('/conversation/:phone', adminAuth, getConversationHistory);

export default router;
