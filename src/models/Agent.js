// Human agent for dashboard (passwordHash excluded from queries by default via select: false)
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';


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

agentSchema.pre('save', async function(next) {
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

agentSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.passwordHash);
  } catch (error) {
    console.error('[Agent] Error comparing passwords:', error);
    return false;
  }
};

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

