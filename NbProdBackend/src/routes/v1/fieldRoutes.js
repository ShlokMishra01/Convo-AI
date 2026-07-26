const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler");
const {
  getFields,
  getUserFieldConfig,
  updateUserFieldConfig,
  getCategoryFieldSchema,
  createCustomField,
} = require("../../controllers/fieldController");

// All routes are protected
router.get("", tokenHandler, getFields);
router.get("/config", tokenHandler, getUserFieldConfig);
router.put("/config", tokenHandler, updateUserFieldConfig);
router.get("/category/:categoryId", tokenHandler, getCategoryFieldSchema);
router.post("", tokenHandler, createCustomField);

module.exports = router;
