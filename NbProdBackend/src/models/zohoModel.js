const mongoose = require('mongoose');

const zohoSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency',
    index: true
  },
  access_token: {
    type: String,
    required: true,
  },
  refresh_token: {
    type: String,
    required: true,
  },
  api_domain: {
    type: String,
    required: true,
  },
  expires_in: {
    type: Number,
    required: true,
  },
  /*
   * The OAuth app these tokens belong to.
   *
   * A platform-registered app leaves these null and the refresh flow falls back
   * to ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET. A workspace that connected via a Self
   * Client stores its OWN credentials here, because the hourly token refresh
   * needs the same client that minted the refresh token — env fallback would
   * refresh against the wrong app and fail. See zohoClientCreds().
   *
   * NOTE: stored as-is, matching this model's existing plaintext tokens. The
   * whole document should be encrypted at rest — a pre-existing gap this widens,
   * flagged rather than silently accepted.
   */
  client_id: {
    type: String,
    default: null,
  },
  client_secret: {
    type: String,
    default: null,
  },
  // accounts.zoho.in vs .com vs .eu — the token endpoint is region-specific, so
  // a refresh must go back to the same region the connection was made in.
  accounts_url: {
    type: String,
    default: "https://accounts.zoho.in",
  },
  fieldMappings: {
    type: Map,
    of: String,
    default: {}
  },
  syncEnabled: {
    type: Boolean,
    default: true,
  },
  created_at: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Update the updatedAt field before saving
zohoSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

module.exports = mongoose.model('Zoho', zohoSchema); 