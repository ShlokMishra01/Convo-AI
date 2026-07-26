const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const fetch = require('node-fetch');

/**
 * Media Service
 * Handles media uploads, validation, and URL management
 */

const UPLOAD_DIR = path.join(__dirname, '../../uploads/media');
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB default
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/3gp', 'video/quicktime'];
const ALLOWED_DOCUMENT_TYPES = ['application/pdf', 'application/msword', 
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'];

// Ensure upload directory exists
async function ensureUploadDir() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
  } catch (error) {
    console.error('[MediaService] Error creating upload directory:', error);
  }
}

// Initialize on module load
ensureUploadDir();

/**
 * Parse size string (e.g., "10MB") to bytes
 */
function parseSize(sizeStr) {
  const units = {
    'B': 1,
    'KB': 1024,
    'MB': 1024 * 1024,
    'GB': 1024 * 1024 * 1024
  };
  
  const match = sizeStr.match(/^(\d+)([A-Z]+)$/i);
  if (!match) return MAX_FILE_SIZE;
  
  const size = parseInt(match[1]);
  const unit = match[2].toUpperCase();
  
  return size * (units[unit] || 1);
}

/**
 * Validate file type
 */
function validateFileType(mimetype, allowedTypes) {
  if (!allowedTypes || allowedTypes.length === 0) return true;
  
  const typeMap = {
    'image': ALLOWED_IMAGE_TYPES,
    'video': ALLOWED_VIDEO_TYPES,
    'document': ALLOWED_DOCUMENT_TYPES
  };
  
  for (const allowedType of allowedTypes) {
    const validMimeTypes = typeMap[allowedType.toLowerCase()];
    if (validMimeTypes && validMimeTypes.includes(mimetype)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Upload media file
 */
async function uploadMedia(file, options = {}) {
  const {
    maxSize = MAX_FILE_SIZE,
    allowedTypes = ['image', 'video', 'document'],
    providerName = 'default'
  } = options;
  
  // Validate file size
  if (file.size > maxSize) {
    throw new Error(`File size exceeds maximum allowed size of ${(maxSize / (1024 * 1024)).toFixed(2)}MB`);
  }
  
  // Validate file type
  if (!validateFileType(file.mimetype, allowedTypes)) {
    throw new Error(`File type ${file.mimetype} is not allowed. Allowed types: ${allowedTypes.join(', ')}`);
  }
  
  // Generate unique filename
  const ext = path.extname(file.originalname);
  const uniqueName = `${crypto.randomBytes(16).toString('hex')}${ext}`;
  const filePath = path.join(UPLOAD_DIR, providerName, uniqueName);
  const relativePath = path.join('media', providerName, uniqueName);
  
  // Ensure provider directory exists
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  
  // Save file
  await fs.writeFile(filePath, file.buffer);
  
  // Return file info
  return {
    filename: uniqueName,
    originalName: file.originalname,
    path: filePath,
    relativePath: relativePath,
    url: `/uploads/${relativePath.replace(/\\/g, '/')}`,  // Public URL
    size: file.size,
    mimetype: file.mimetype,
    type: getMediaType(file.mimetype)
  };
}

/**
 * Get media type from mimetype
 */
function getMediaType(mimetype) {
  if (ALLOWED_IMAGE_TYPES.includes(mimetype)) return 'image';
  if (ALLOWED_VIDEO_TYPES.includes(mimetype)) return 'video';
  if (ALLOWED_DOCUMENT_TYPES.includes(mimetype)) return 'document';
  return 'unknown';
}

/**
 * Validate media URL (check if accessible)
 */
async function validateMediaUrl(url, timeout = 5000) {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      return {
        valid: false,
        error: `URL returned status ${response.status}`
      };
    }
    
    const contentType = response.headers.get('content-type');
    const contentLength = response.headers.get('content-length');
    
    return {
      valid: true,
      contentType,
      contentLength: contentLength ? parseInt(contentLength) : null
    };
  } catch (error) {
    return {
      valid: false,
      error: error.message || 'Failed to validate URL'
    };
  }
}

/**
 * Get media metadata from URL
 */
async function getMediaMetadata(url) {
  try {
    const validation = await validateMediaUrl(url);
    if (!validation.valid) {
      return {
        error: validation.error
      };
    }
    
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    const mimetype = validation.contentType || getMimeTypeFromExt(ext);
    
    return {
      url,
      mimetype,
      type: getMediaType(mimetype),
      size: validation.contentLength,
      filename: path.basename(new URL(url).pathname)
    };
  } catch (error) {
    return {
      error: error.message
    };
  }
}

/**
 * Get mimetype from file extension
 */
function getMimeTypeFromExt(ext) {
  const mimeTypes = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.3gp': 'video/3gp',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  };
  
  return mimeTypes[ext.toLowerCase()] || 'application/octet-stream';
}

/**
 * Format media for AiSensy
 * Converts Google Drive view URLs to direct download URLs
 * Extracts proper filename from URL or uses provided filename
 */
function formatMediaForAiSensy(media) {
  if (!media || !media.url) {
    return {
      url: '',
      filename: ''
    };
  }
  
  let url = media.url;
  let filename = media.filename || '';
  
  // Convert Google Drive view URLs to direct download URLs
  // Format: https://drive.google.com/file/d/FILE_ID/view?usp=drivesdk
  // IMPORTANT: Google Drive URLs often don't work with WhatsApp APIs like AiSensy
  // because they require authentication, redirects, or cookies. Use uploaded media URLs instead.
  const googleDriveViewMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (googleDriveViewMatch) {
    const fileId = googleDriveViewMatch[1];
    // Try the standard direct download format
    // Note: This requires the file to be shared with "Anyone with the link can view"
    url = `https://drive.google.com/uc?export=download&id=${fileId}`;
    console.warn('[MediaService] ⚠️ Google Drive URL detected - These often fail with WhatsApp APIs:', {
      original: media.url,
      converted: url,
      fileId,
      criticalWarning: 'Google Drive URLs typically DO NOT work with AiSensy/WhatsApp APIs because:',
      reasons: [
        '1. Google Drive requires authentication/cookies',
        '2. Multiple redirects prevent direct file access',
        '3. WhatsApp APIs need direct HTTP/HTTPS file URLs',
        '4. Google Drive may block automated access'
      ],
      solution: 'Upload the file to your server or use a public CDN (Cloudinary, AWS S3, etc.) and use that direct URL instead'
    });
  }
  
  // Extract filename from URL if not provided
  if (!filename || filename.trim() === '') {
    // For Google Drive URLs, we can't extract filename from the converted URL
    // So we'll use the media type to generate an appropriate filename
    if (url.includes('drive.google.com')) {
      // For Google Drive, use media type to determine extension
      const extension = media.type === 'video' ? 'mp4' : 
                       media.type === 'document' ? 'pdf' : 
                       media.type === 'image' ? 'jpg' : 'file';
      filename = `document.${extension}`;
    } else {
      try {
        // Try to extract from original URL path (before conversion)
        const originalUrl = media.url;
        const urlObj = new URL(originalUrl);
        const pathname = urlObj.pathname;
        
        // Get filename from path (last segment)
        const pathParts = pathname.split('/').filter(p => p);
        if (pathParts.length > 0) {
          const lastPart = pathParts[pathParts.length - 1];
          // Remove query params and hash
          const extractedFilename = lastPart.split('?')[0].split('#')[0];
          
          // Only use if it's a valid filename (not 'view', 'download', 'uc', etc.)
          if (extractedFilename && 
              extractedFilename !== 'view' && 
              extractedFilename !== 'download' && 
              extractedFilename !== 'uc' &&
              extractedFilename.includes('.')) {
            filename = extractedFilename;
          }
        }
        
        // If still no valid filename, use media type
        if (!filename || filename === 'view' || filename === 'download' || filename === 'uc') {
          const extension = media.type === 'video' ? 'mp4' : 
                           media.type === 'document' ? 'pdf' : 
                           media.type === 'image' ? 'jpg' : 'file';
          filename = `document.${extension}`;
        }
      } catch (error) {
        // If URL parsing fails, use default filename based on type
        const extension = media.type === 'video' ? 'mp4' : 
                         media.type === 'document' ? 'pdf' : 
                         media.type === 'image' ? 'jpg' : 'file';
        filename = `document.${extension}`;
      }
    }
  }
  
  console.log('[MediaService] Formatted media for AiSensy:', {
    originalUrl: media.url,
    formattedUrl: url,
    filename: filename,
    type: media.type
  });
  
  return {
    url: url,
    filename: filename
  };
}

/**
 * Delete media file
 */
async function deleteMedia(filePath) {
  try {
    await fs.unlink(filePath);
    return true;
  } catch (error) {
    console.error('[MediaService] Error deleting media:', error);
    return false;
  }
}

module.exports = {
  uploadMedia,
  validateMediaUrl,
  getMediaMetadata,
  formatMediaForAiSensy,
  deleteMedia,
  parseSize,
  validateFileType,
  getMediaType,
  MAX_FILE_SIZE,
  ALLOWED_IMAGE_TYPES,
  ALLOWED_VIDEO_TYPES,
  ALLOWED_DOCUMENT_TYPES
};
