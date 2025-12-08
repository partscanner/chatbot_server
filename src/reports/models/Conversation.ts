import mongoose, { Schema, Document, Types } from 'mongoose';

export type ConversationStatus = 'open' | 'closed';
export type WorkflowStatus = 'new' | 'in_progress' | 'no_answer' | 'won' | 'lost';

export interface IConversation extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  userPhone: string;
  status: ConversationStatus;
  workflowStatus: WorkflowStatus;
  partDescription?: string;
  plate?: string;
  vehicle?: unknown;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userPhone: { type: String, required: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    workflowStatus: {
      type: String,
      enum: ['new', 'in_progress', 'no_answer', 'won', 'lost'],
      default: 'new',
    },
    partDescription: { type: String },
    plate: { type: String },
    vehicle: { type: Schema.Types.Mixed },
  },
  {
    timestamps: true,
    collection: 'conversations',
  }
);

// Indexes for efficient queries
ConversationSchema.index({ userId: 1, createdAt: -1 });
ConversationSchema.index({ workflowStatus: 1, createdAt: -1 });

export const Conversation =
  mongoose.models.Conversation ||
  mongoose.model<IConversation>('Conversation', ConversationSchema);

