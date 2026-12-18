require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/User");

const [name, email, password] = process.argv.slice(2);

if (!name || !email || !password) {
  console.log('Istemal: node createAdmin.js "Naam" email password');
  process.exit(1);
}

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    const user = await User.create({ name, email, password, role: "admin" });
    console.log("Admin ban gaya:", user.email, "| role:", user.role);
    process.exit(0);
  })
  .catch((err) => {
    console.error("Masla:", err.message);
    process.exit(1);
  });