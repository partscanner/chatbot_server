import mongoose from 'mongoose';
import { normalizePlate } from '../utils/licensePlate.js';

const userSchema = new mongoose.Schema({
  phone: {
    type: String,
    required: true,
    unique: true,
    index: true,
    trim: true
  },
  language: {
    type: String,
    default: 'he',
    enum: ['he', 'en']
  },
  vehicles: [{
    plate: {
      type: String,
      required: true
    },
    make: {
      type: String,
      default: null
    },
    model: {
      type: String,
      default: null
    },
    year: {
      type: String,
      default: null
    },
    color: {
      type: String,
      default: null
    },
    isActiveData: {
      type: Boolean,
      default: true
    },
    lastUsedAt: {
      type: Date,
      default: Date.now
    }
  }],
  lastUsedVehiclePlate: {
    type: String,
    default: null
  },
  // State machine fields for Studio integration
  state: {
    type: String,
    enum: ['idle', 'awaiting_plate', 'menu_for_saved_car', 'awaiting_part_for_saved_car', 'awaiting_part_for_new_car'],
    default: 'idle'
  },
  // Mode: 'bot' for bot interaction, 'human' when handed off to human agent
  mode: {
    type: String,
    enum: ['bot', 'human'],
    default: 'bot'
  },
  lastPlate: {
    type: String,
    default: null
  },
  lastVehicle: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

userSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

/**
 * Upserts a vehicle for this user.
 * If vehicle with same plate exists, updates it.
 * If not, adds new vehicle.
 * Updates lastUsedVehiclePlate.
 * 
 * @param {object} vehicleData - Vehicle data
 * @param {string} vehicleData.plate - License plate (will be normalized)
 * @param {string} vehicleData.make - Vehicle make
 * @param {string} vehicleData.model - Vehicle model
 * @param {string} vehicleData.year - Manufacturing year
 * @param {string} vehicleData.color - Vehicle color
 * @param {boolean} vehicleData.isActiveData - From active dataset?
 */
userSchema.methods.upsertVehicle = function({ plate, make, model, year, color, isActiveData }) {
  if (!plate) {
    console.warn('⚠️  Cannot upsert vehicle without plate');
    return;
  }

  const normalizedPlate = normalizePlate(plate);
  if (!normalizedPlate) {
    console.warn(`⚠️  Invalid plate format for upsert: ${plate}`);
    return;
  }

  const existing = this.vehicles.find(v => v.plate === normalizedPlate);

  if (existing) {
    console.log(`🔄 Updating existing vehicle for user ${this.phone}: ${normalizedPlate}`);
    
    existing.make = make ?? existing.make;
    existing.model = model ?? existing.model;
    existing.year = year ?? existing.year;
    existing.color = color ?? existing.color;
    
    if (typeof isActiveData === 'boolean') {
      existing.isActiveData = isActiveData;
    }
    
    existing.lastUsedAt = new Date();
  } else {
    console.log(`➕ Adding new vehicle for user ${this.phone}: ${normalizedPlate}`);
    
    this.vehicles.push({
      plate: normalizedPlate,
      make: make ?? null,
      model: model ?? null,
      year: year ?? null,
      color: color ?? null,
      isActiveData: typeof isActiveData === 'boolean' ? isActiveData : true,
      lastUsedAt: new Date()
    });
  }

  this.lastUsedVehiclePlate = normalizedPlate;
};

userSchema.statics.findOrCreateByPhone = async function(phone) {
  try {
    let user = await this.findOne({ phone });
    
    if (!user) {
      console.log(`📝 Creating new user for phone: ${phone}`);
      user = await this.create({
        phone,
        language: 'he'
      });
    }
    
    return user;
  } catch (error) {
    console.error('❌ Error in findOrCreateByPhone:', error);
    throw error;
  }
};

const User = mongoose.model('User', userSchema);

export default User;

