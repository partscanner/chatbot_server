import express from 'express';
import { sendTestWhatsAppMessage } from '../controllers/debug.controller.js';

const router = express.Router();

router.post('/whatsapp-test', sendTestWhatsAppMessage);

export default router;
