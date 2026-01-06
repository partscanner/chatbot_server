// Messages tied to Session (direct webhook flow, not human handoff)
import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  session: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    required: true,
    index: true
  },
  direction: {
    type: String,
    enum: ['inbound', 'outbound'],
    required: true
  },
  type: {
    type: String,
    default: 'text'
  },
  body: {
    type: String,
    default: ''
  },
  whatsappMessageId: {
    type: String,
    default: null
  },
  from: {
    type: String,
    default: null
  },
  to: {
    type: String,
    default: null
  },
  rawPayload: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  sentByHuman: {
    type: Boolean,
    default: false,
    index: true
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

messageSchema.index({ session: 1, createdAt: 1 });

const Message = mongoose.model('Message', messageSchema);

export default Message;

