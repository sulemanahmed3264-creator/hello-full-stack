const jwt = require("jsonwebtoken");
const User = require("../models/User");
const config = require("../config/config");

const protect = async (req, res, next) => {
  try {
    // 1) Header se token nikalo: "Authorization: Bearer <token>"
    let token;
    const header = req.headers.authorization;

    if (header && header.startsWith("Bearer ")) {
      token = header.split(" ")[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Pehle login karo (token nahi mila)",
      });
    }

    // 2) Token verify karo (signature aur expiry dono check hoti hain)
    const decoded = jwt.verify(token, config.jwtSecret);

    // 3) User abhi database me hai?
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Is token ka user maujood nahi",
      });
    }

    // 4) Aage ke routes ke liye user yaad rakho
    req.user = user;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expire ho gaya, dobara login karo",
      });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Token ghalat hai",
      });
    }

    next(error);
  }
};
// Role check: authorize("admin") ya authorize("admin", "editor")
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    // protect pehle chalna chahiye, warna req.user nahi hoga
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Pehle login karo",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Is kaam ki ijazat aap ke role ko nahi hai",
      });
    }

    next();
  };
};
module.exports = { protect, authorize };