const crypto = require('crypto');

// Encryption key from environment variable. Used to encrypt stored third-party
// secrets (workspace AI provider keys, etc.) at rest.
const DEFAULT_DEV_KEY = 'default-32-character-secret-key!'; // Must be 32 characters
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || DEFAULT_DEV_KEY;

// This default is public (it ships in the source). Anything encrypted under it is
// effectively unprotected, so refuse to boot with it in production and warn loudly
// elsewhere. Set ENCRYPTION_KEY to a private 32-char value — see .env.example.
if (ENCRYPTION_KEY === DEFAULT_DEV_KEY) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'ENCRYPTION_KEY is not set. Refusing to start in production with the built-in ' +
        'default key (it is public). Set ENCRYPTION_KEY to a private 32-character string.'
    );
  }
  console.warn(
    '[encryption] WARNING: using the built-in default ENCRYPTION_KEY. Set a private ' +
      'ENCRYPTION_KEY in .env before storing real credentials.'
  );
}

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;

/**
 * Encrypt sensitive data (API keys, tokens, etc.)
 * @param {string} text - Plain text to encrypt
 * @returns {string} - Encrypted text in format: iv:encryptedData
 */
function encrypt(text) {
  if (!text) return text;
  
  try {
    // Create a random initialization vector
    const iv = crypto.randomBytes(IV_LENGTH);
    
    // Create cipher
    const cipher = crypto.createCipheriv(
      ALGORITHM,
      Buffer.from(ENCRYPTION_KEY.padEnd(32, '0').slice(0, 32)),
      iv
    );
    
    // Encrypt the text
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    // Return IV and encrypted data (separated by :)
    return iv.toString('hex') + ':' + encrypted;
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt data');
  }
}

/**
 * Decrypt encrypted data
 * @param {string} text - Encrypted text in format: iv:encryptedData
 * @returns {string} - Decrypted plain text
 */
function decrypt(text) {
  if (!text) return text;
  
  try {
    // Split IV and encrypted data
    const parts = text.split(':');
    if (parts.length !== 2) {
      throw new Error('Invalid encrypted data format');
    }
    
    const iv = Buffer.from(parts[0], 'hex');
    const encryptedText = parts[1];
    
    // Create decipher
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      Buffer.from(ENCRYPTION_KEY.padEnd(32, '0').slice(0, 32)),
      iv
    );
    
    // Decrypt the text
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    console.error('Decryption error:', error);
    throw new Error('Failed to decrypt data');
  }
}

/**
 * Encrypt credentials object
 * @param {object} credentials - Credentials object to encrypt
 * @returns {object} - Object with encrypted values
 */
function encryptCredentials(credentials) {
  if (!credentials || typeof credentials !== 'object') {
    return credentials;
  }
  
  const encrypted = {};
  
  for (const [key, value] of Object.entries(credentials)) {
    if (typeof value === 'string' && value) {
      encrypted[key] = encrypt(value);
    } else if (typeof value === 'object' && value !== null) {
      encrypted[key] = encryptCredentials(value);
    } else {
      encrypted[key] = value;
    }
  }
  
  return encrypted;
}

/**
 * Decrypt credentials object
 * @param {object} credentials - Credentials object with encrypted values
 * @returns {object} - Object with decrypted values
 */
function decryptCredentials(credentials) {
  if (!credentials || typeof credentials !== 'object') {
    return credentials;
  }
  
  const decrypted = {};
  
  for (const [key, value] of Object.entries(credentials)) {
    if (typeof value === 'string' && value && value.includes(':')) {
      try {
        decrypted[key] = decrypt(value);
      } catch (error) {
        // If decryption fails, assume it's not encrypted
        decrypted[key] = value;
      }
    } else if (typeof value === 'object' && value !== null) {
      decrypted[key] = decryptCredentials(value);
    } else {
      decrypted[key] = value;
    }
  }
  
  return decrypted;
}

module.exports = {
  encrypt,
  decrypt,
  encryptCredentials,
  decryptCredentials
};
