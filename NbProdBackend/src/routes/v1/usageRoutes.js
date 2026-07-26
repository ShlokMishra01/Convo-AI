const express = require('express');
const tokenHandler = require('../../middlewares/validateTokenHandler');
const { usage } = require('../../controllers/usageController');
const router = express.Router();

router.get('/', tokenHandler, usage);

module.exports = router;
