const mongoose = require('mongoose');

const verificationTokenSchema = new mongoose.Schema({
  email: { 
    type: String, 
    required: true,
    trim: true,
    unique: true // Ensure each email has only one active token
  },
  otp: { 
    type: String, 
    required: true 
  },
  expires: { 
    type: Date, 
    required: true 
  },
  isVerified: { 
    type: Boolean, 
    default: false 
  },
  createdAt: { 
    type: Date, 
    default: Date.now,
    expires: 600 // Document will be automatically deleted after 10 minutes
  },
  resendCount: { 
    type: Number, 
    default: 0,
    max: 15 // Maximum number of OTP resend attempts
  },
  lastResendTime: { 
    type: Date 
  }
});

// Create TTL index on expires field
verificationTokenSchema.index({ expires: 1 }, { expireAfterSeconds: 0 });

// Pre-save middleware to ensure expires is set
verificationTokenSchema.pre('save', function(next) {
  if (!this.expires) {
    this.expires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now
  }
  next();
});

// Instance method to check if token is expired
verificationTokenSchema.methods.isExpired = function() {
  return Date.now() > this.expires;
};

// Instance method to check if can resend OTP
verificationTokenSchema.methods.canResendOTP = function() {
  if (this.resendCount >= 15) return false;
  if (!this.lastResendTime) return true;
  
  // Check if 1 minute has passed since last resend
  const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
  return this.lastResendTime < oneMinuteAgo;
};

// Static method to cleanup expired tokens
verificationTokenSchema.statics.cleanupExpired = async function() {
  return this.deleteMany({
    $or: [
      { expires: { $lt: new Date() } },
      { createdAt: { $lt: new Date(Date.now() - 600 * 1000) } }
    ]
  });
};

const VerificationToken = mongoose.model('VerificationToken', verificationTokenSchema);

module.exports = VerificationToken;
