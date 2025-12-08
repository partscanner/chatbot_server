import mongoose, { Schema, Document, Types } from 'mongoose';

export type MessageDirection = 'inbound' | 'outbound';

/**
 * Legacy Message model - fallback for older data
 */
export interface IMessage extends Document {
  _id: Types.ObjectId;
  session: string | Types.ObjectId;
  direction: MessageDirection;
  text: string;
  userPhone: string;
  createdAt: Date;
  updatedAt: Date;
}

const MessageSchema = new Schema<IMessage>(
  {
    session: { type: Schema.Types.Mixed },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    text: { type: String, default: '' },
    userPhone: { type: String },
  },
  {
    timestamps: true,
    collection: 'messages',
  }
);

// Indexes for efficient queries
MessageSchema.index({ userPhone: 1, createdAt: -1 });
MessageSchema.index({ direction: 1, createdAt: -1 });

export const Message =
  mongoose.models.Message || mongoose.model<IMessage>('Message', MessageSchema);

