const mongoose = require('mongoose');

const broadcastSchema = new mongoose.Schema({
  ownerEmail: { 
    type: String, 
    required: true, 
    trim: true 
  },
  createdAt: { 
    type: Date, 
    default: Date.now 
  },
  phoneNumbers: { 
    type: [String], // Array of phone numbers
    required: true 
  },
  callDetails: { 
    type: [{ 
      number: { type: String, required: true }, 
      callId: String, 
      successful: Boolean, 
      reason: String 
    }],
    default: [] // Default to an empty array
  },
  assistant: {
    name: { 
      type: String, 
    
    },
    assistantId: { 
      type: String, 
      
    }
  },
  broadcastName: { 
    type: String, 
    required: true, 
    unique: true, // Ensure broadcast name is unique
    trim: true 
  },
  scheduled: { 
    type: Boolean, 
    default: false // Default to false
  },
  startTime: { 
    type: Date, 
    required: function() { return this.scheduled; } // Required if scheduled is true
  }
});

// Create the Broadcast model
module.exports = mongoose.model('Broadcast', broadcastSchema);

