const express = require("express");
const router = express.Router();
const tokenHandler = require("../../middlewares/validateTokenHandler");
const {
  getCategoryStructuredDataSchema,
  createOrUpdateCategoryStructuredDataSchema,
  deleteCategoryStructuredDataSchema,
} = require("../../controllers/structuredDataSchemaController");

// Get structured data schema for a category
router.get("/category/:categoryId", tokenHandler, getCategoryStructuredDataSchema);

// Create or update structured data schema for a category
router.post("/category/:categoryId", tokenHandler, createOrUpdateCategoryStructuredDataSchema);

// Delete structured data schema for a category
router.delete("/category/:categoryId", tokenHandler, deleteCategoryStructuredDataSchema);

module.exports = router;
