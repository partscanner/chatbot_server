import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

/**
 * Agent Model
 * 
 * Represents a human agent who can handle customer conversations
 * via the Agent Dashboard.
 * 
 * Currently supports one agent, but designed to be extensible.
 */

const agentSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  passwordHash: {
    type: String,
    required: true,
    select: false // Don't include in queries by default
  },
  role: {
    type: String,
    enum: ['agent', 'admin'],
    default: 'agent'
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, { 
  timestamps: true 
});

/**
 * Hash password before saving
 */
agentSchema.pre('save', async function(next) {
  // Only hash the password if it has been modified (or is new)
  if (!this.isModified('passwordHash')) {
    return next();
  }

  try {
    const salt = await bcrypt.genSalt(10);
    this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Compare provided password with hashed password
 * @param {string} candidatePassword - Plain text password to check
 * @returns {Promise<boolean>} True if password matches
 */
agentSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    // Note: this.passwordHash will only be available if we explicitly selected it
    return await bcrypt.compare(candidatePassword, this.passwordHash);
  } catch (error) {
    console.error('[Agent] Error comparing passwords:', error);
    return false;
  }
};

/**
 * Get agent's public profile (without sensitive data)
 * @returns {object} Public agent data
 */
agentSchema.methods.toPublicProfile = function() {
  return {
    id: this._id,
    email: this.email,
    name: this.name,
    role: this.role,
    isActive: this.isActive
  };
};

const Agent = mongoose.model('Agent', agentSchema);

export default Agent;

