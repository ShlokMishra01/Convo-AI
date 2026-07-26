const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler.js");
const { getConfig, updateConfig } = require("../../controllers/configController.js");

router.get("/", tokenHandler, getConfig);
router.put("/", tokenHandler, updateConfig);

module.exports = router;