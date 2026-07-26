const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const mediaController = require('../../controllers/mediaController');

// All routes are protected
router.use(tokenHandler);

// Media routes - uploadMedia already includes multer middleware
router.post('/upload', ...mediaController.uploadMedia);
router.post('/validate-url', mediaController.validateMediaUrl);
router.delete('/:filename', mediaController.deleteMedia);

module.exports = router;
