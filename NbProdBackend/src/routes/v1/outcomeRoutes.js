const express = require("express");
const router = express.Router();
const {
  getCategoryOutcomes,
  createOrUpdateCategoryOutcomes,
  getDefaultOutcomes,
} = require("../../controllers/outcomeController");
const tokenHandler = require("../../middlewares/validateTokenHandler");

// All routes require authentication
router.use(tokenHandler);

router.get("/default", getDefaultOutcomes);
router.get("/category/:categoryId", getCategoryOutcomes);
router.post("/category/:categoryId", createOrUpdateCategoryOutcomes);

module.exports = router;
