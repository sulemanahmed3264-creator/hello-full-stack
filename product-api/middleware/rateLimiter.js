const { rateLimit } = require("express-rate-limit");
const config = require("../config/config");

// Jab limit paar ho jaye to ye jawab jaye (aap ke format me)
const limitHandler = (req, res) => {
  res.status(429).json({
    success: false,
    message: "Bohat zyada koshishein ho gayin, thori der baad dobara try karo",
  });
};

// Login: 15 minute me sirf 5 koshishein (brute-force se bachao)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
  skip: () => config.nodeEnv === "test", // automatic tests me band
});

// Register: ek ghante me 10 accounts (spam se bachao)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
  skip: () => config.nodeEnv === "test",
});

module.exports = { loginLimiter, registerLimiter };