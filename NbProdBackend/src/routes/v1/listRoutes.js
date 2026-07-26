const express = require("express");
const router = express.Router();
const {
  getCategoryLists,
  createList,
  updateList,
  deleteList,
} = require("../../controllers/listController");
const tokenHandler = require("../../middlewares/validateTokenHandler");

// All routes require authentication
router.use(tokenHandler);

router.get("/category/:categoryId", getCategoryLists);
router.post("", createList);
router.put("/:listId", updateList);
router.delete("/:listId", deleteList);

module.exports = router;
