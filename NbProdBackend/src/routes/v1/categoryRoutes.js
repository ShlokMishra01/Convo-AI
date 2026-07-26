const express = require("express");
const tokenHandler = require("../../middlewares/validateTokenHandler");
const { getCategories, addCategory, deleteCategory, updateCategory , getIndustryPresets } = require("../../controllers/categoryController");
const router = express.Router();

router.get("/get-categories", tokenHandler, getCategories);
router.post("/add-category", tokenHandler, addCategory);
router.delete("/delete-categories", tokenHandler, deleteCategory);
router.patch("/update-category/:categoryId", tokenHandler, updateCategory);

router.get('/industry-presets', tokenHandler, getIndustryPresets);

module.exports = router;