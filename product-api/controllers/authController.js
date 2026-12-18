const jwt = require("jsonwebtoken");
const User = require("../models/User");
const config = require("../config/config");

// Token banane ka helper
const signToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role }, // payload: sirf zaroori cheezein
    config.jwtSecret,                  // gupt chaabi
    { expiresIn: config.jwtExpiresIn } // token ki zindagi
  );
};

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    // Sirf ye 3 cheezein uthao. role body se kabhi nahi lete.
    const { name, email, password } = req.body;

    const user = await User.create({ name, email, password });

    res.status(201).json({
      success: true,
      message: "Registration kamyab ho gayi",
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // select: false ki wajah se password ko "+password" se manga rahe hain
    const user = await User.findOne({ email }).select("+password");

    // Ghalat email ho ya ghalat password: jawab ek hi
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Email ya password ghalat hai",
      });
    }

    const token = signToken(user);

    res.status(200).json({
      success: true,
      message: "Login kamyab",
      token,
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};
// GET /api/auth/me  (protect ke baad hi chalega)
const getMe = (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  });
};
module.exports = { register, login, getMe };