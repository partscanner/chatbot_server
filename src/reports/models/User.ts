import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IVehicle {
  plate: string;
  make?: string;
  model?: string;
  year?: number;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  phone: string;
  language?: string;
  state?: string;
  mode?: string;
  vehicles: IVehicle[];
  createdAt: Date;
  updatedAt: Date;
}

const VehicleSchema = new Schema<IVehicle>(
  {
    plate: { type: String },
    make: { type: String },
    model: { type: String },
    year: { type: Number },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    phone: { type: String, unique: true, required: true },
    language: { type: String },
    state: { type: String },
    mode: { type: String },
    vehicles: { type: [VehicleSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);

