const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middleware/authJwt");
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} = require("../controllers/productController");

// GET sab ke liye khula hai
// Create, Update, Delete: pehle login (protect), phir sirf admin (authorize)
router
  .route("/")
  .get(getProducts)
  .post(protect, authorize("admin"), createProduct);

router
  .route("/:id")
  .get(getProductById)
  .put(protect, authorize("admin"), updateProduct)
  .delete(protect, authorize("admin"), deleteProduct);

module.exports = router;