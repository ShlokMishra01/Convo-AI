const asyncHandler = require('express-async-handler');
const multer = require('multer');
const path = require('path');
const mediaService = require('../services/mediaService');
const ProviderConfig = require('../models/providerConfigModel');
const CommunicationProvider = require('../models/communicationProviderModel');

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: {
    fileSize: mediaService.MAX_FILE_SIZE
  },
  fileFilter: (req, file, cb) => {
    // Validate file type
    const allowedTypes = [
      ...mediaService.ALLOWED_IMAGE_TYPES,
      ...mediaService.ALLOWED_VIDEO_TYPES,
      ...mediaService.ALLOWED_DOCUMENT_TYPES
    ];
    
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type. Allowed types: images, videos, documents`));
    }
  }
}).single('media');

/**
 * @desc    Upload media file
 * @route   POST /api/media/upload
 * @access  Private
 */
const uploadMedia = asyncHandler(async (req, res) => {
  const { providerId } = req.body;
  // Get user info from req.user (set by token handler, won't be overwritten by multer)
  // Fallback to req.body.user for backward compatibility
  const userInfo = req.user || req.body.user;
  if (!userInfo) {
    res.status(401);
    throw new Error('User authentication required');
  }
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = userInfo;
  
  if (!req.file) {
    res.status(400);
    throw new Error('No file uploaded');
  }
  
  // Get provider config if providerId is provided
  let providerConfig = null;
  let providerName = 'default';
  
  if (providerId) {
    // Verify provider access
    const query = { _id: providerId };
    
    if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
      query.userId = activeUserId;
    } else if (role === 'agency_owner' && agencyId) {
      query.agencyId = agencyId;
    } else if (isSuperAdmin && activeAgencyId) {
      query.agencyId = activeAgencyId;
    } else {
      const User = require('../models/userModel');
      const user = await User.findOne({ email });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      query.userId = user._id;
    }
    
    const provider = await CommunicationProvider.findOne(query).lean();
    if (provider) {
      providerName = provider.provider;
      providerConfig = await ProviderConfig.findOne({ providerId: provider._id });
    }
  }
  
  // Get validation rules from config
  const validationOptions = {
    maxSize: mediaService.MAX_FILE_SIZE,
    allowedTypes: ['image', 'video', 'document']
  };
  
  if (providerConfig && providerConfig.mediaConfig) {
    if (providerConfig.mediaConfig.validation) {
      const validation = providerConfig.mediaConfig.validation;
      if (validation.maxSize) {
        validationOptions.maxSize = mediaService.parseSize(validation.maxSize);
      }
      if (validation.allowedTypes && validation.allowedTypes.length > 0) {
        validationOptions.allowedTypes = validation.allowedTypes;
      }
    }
  }
  
  // Upload file
  const fileInfo = await mediaService.uploadMedia(req.file, {
    ...validationOptions,
    providerName
  });
  
  // Construct public URL
  const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 3500}`;
  const publicUrl = `${baseUrl}${fileInfo.url}`;
  
  res.status(200).json({
    success: true,
    message: 'Media uploaded successfully',
    data: {
      ...fileInfo,
      url: publicUrl,
      publicUrl: publicUrl
    }
  });
});

/**
 * @desc    Validate media URL
 * @route   POST /api/media/validate-url
 * @access  Private
 */
const validateMediaUrl = asyncHandler(async (req, res) => {
  const { url } = req.body;
  
  if (!url) {
    res.status(400);
    throw new Error('URL is required');
  }
  
  const validation = await mediaService.validateMediaUrl(url);
  
  if (validation.valid) {
    const metadata = await mediaService.getMediaMetadata(url);
    res.status(200).json({
      success: true,
      message: 'URL is valid',
      data: {
        ...validation,
        ...metadata
      }
    });
  } else {
    res.status(400).json({
      success: false,
      message: 'URL validation failed',
      error: validation.error
    });
  }
});

/**
 * @desc    Delete media file
 * @route   DELETE /api/media/:filename
 * @access  Private
 */
const deleteMedia = asyncHandler(async (req, res) => {
  const { filename } = req.params;
  const { providerId } = req.query;
  
  // TODO: Add access control - verify user has access to this media
  
  const fs = require('fs').promises;
  const path = require('path');
  const mediaService = require('../services/mediaService');
  
  // Construct file path
  const providerName = providerId ? 'provider' : 'default';
  const filePath = path.join(__dirname, '../../uploads/media', providerName, filename);
  
  try {
    await fs.unlink(filePath);
    res.status(200).json({
      success: true,
      message: 'Media deleted successfully'
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      res.status(404);
      throw new Error('Media file not found');
    }
    throw error;
  }
});

module.exports = {
  uploadMedia: [upload, uploadMedia],
  validateMediaUrl,
  deleteMedia
};
