import mongoose, { Schema, Document, Types } from 'mongoose';

export type MessageDirection = 'inbound' | 'outbound';

export interface IConversationMessage extends Document {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  userId: Types.ObjectId;
  direction: MessageDirection;
  text: string;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationMessageSchema = new Schema<IConversationMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    text: { type: String, default: '' },
  },
  {
    timestamps: true,
    collection: 'conversationmessages',
  }
);

// Indexes for efficient queries
ConversationMessageSchema.index({ userId: 1, createdAt: -1 });
ConversationMessageSchema.index({ conversationId: 1, createdAt: -1 });
ConversationMessageSchema.index({ direction: 1, createdAt: -1 });

export const ConversationMessage =
  mongoose.models.ConversationMessage ||
  mongoose.model<IConversationMessage>('ConversationMessage', ConversationMessageSchema);

