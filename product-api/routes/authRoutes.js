const express = require("express");
const { body } = require("express-validator");
const validate = require("../middleware/validate");
const { loginLimiter, registerLimiter } = require("../middleware/rateLimiter");
const { register, login, getMe } = require("../controllers/authController");
const { protect } = require("../middleware/authJwt");

const router = express.Router();

const registerRules = [
  body("name")
    .trim()
    .notEmpty().withMessage("Name zaroori hai")
    .isLength({ min: 2, max: 50 }).withMessage("Name 2 se 50 characters ka ho"),

  body("email")
    .trim()
    .isEmail().withMessage("Sahi email likho")
    .toLowerCase(),

  body("password")
    .isLength({ min: 8 }).withMessage("Password kam az kam 8 characters ka ho")
    .matches(/[A-Za-z]/).withMessage("Password me kam az kam ek harf ho")
    .matches(/\d/).withMessage("Password me kam az kam ek number ho"),
];

const loginRules = [
  body("email").trim().isEmail().withMessage("Sahi email likho").toLowerCase(),
  body("password").notEmpty().withMessage("Password zaroori hai"),
];

router.post("/register", registerLimiter, registerRules, validate, register);
router.post("/login", loginLimiter, loginRules, validate, login);
router.get("/me", protect, getMe);

module.exports = router;