const express = require("express");
const router = express.Router();
const {
  getCategoryFieldSchema,
  createOrUpdateCategoryFieldSchema,
  getDefaultFieldSchema,
} = require("../../controllers/fieldSchemaController");
const tokenHandler = require("../../middlewares/validateTokenHandler");

// All routes require authentication
router.use(tokenHandler);

router.get("/default", getDefaultFieldSchema);
router.get("/category/:categoryId", getCategoryFieldSchema);
router.post("/category/:categoryId", createOrUpdateCategoryFieldSchema);

module.exports = router;
