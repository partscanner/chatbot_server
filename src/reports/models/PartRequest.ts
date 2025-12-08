import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IPartRequest extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  plate?: string;
  vehicle?: unknown;
  partDescription?: string;
  status?: string;
  createdAt: Date;
  updatedAt: Date;
}

const PartRequestSchema = new Schema<IPartRequest>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    plate: { type: String },
    vehicle: { type: Schema.Types.Mixed },
    partDescription: { type: String },
    status: { type: String },
  },
  {
    timestamps: true,
    collection: 'partrequests',
  }
);

// Indexes for efficient queries
PartRequestSchema.index({ createdAt: -1 });
PartRequestSchema.index({ userId: 1, createdAt: -1 });

export const PartRequest =
  mongoose.models.PartRequest ||
  mongoose.model<IPartRequest>('PartRequest', PartRequestSchema);

