// Temporary session state for direct webhook flow (30-minute TTL, uppercase state constants)
import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['active', 'closed'],
    default: 'active',
    required: true
  },
  state: {
    type: String,
    enum: ['AWAITING_PLATE', 'AWAITING_VEHICLE_CHOICE', 'AWAITING_PART', 'COMPLETED'],
    required: true
  },
  mode: {
    type: String,
    enum: ['BOT', 'HUMAN'],
    default: 'BOT',
    index: true
  },
  awaitingNewSessionConfirmation: {
    type: Boolean,
    default: false
  },
  language: {
    type: String,
    enum: ['he', 'en'],
    default: 'he'
  },
  licensePlate: {
    type: String,
    default: null
  },
  partDescription: {
    type: String,
    default: null
  },
  vehicleMake: {
    type: String,
    default: null
  },
  vehicleModel: {
    type: String,
    default: null
  },
  vehicleYear: {
    type: String,
    default: null
  },
  vehicleColor: {
    type: String,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  lastInteractionAt: {
    type: Date,
    default: Date.now
  },
  endedAt: {
    type: Date,
    default: null
  }
});

sessionSchema.index({ user: 1, status: 1 });

sessionSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

sessionSchema.statics.findActiveByUser = async function(userId) {
  try {
    const session = await this.findOne({
      user: userId,
      status: 'active'
    });
    
    return session;
  } catch (error) {
    console.error('❌ Error in findActiveByUser:', error);
    throw error;
  }
};

sessionSchema.methods.markClosed = function(reason) {
  this.status = 'closed';
  this.endedAt = new Date();
  this.updatedAt = new Date();
  
  if (reason) {
    console.log(`🔒 Closing session ${this._id}: ${reason}`);
  }
};

const Session = mongoose.model('Session', sessionSchema);

export default Session;

