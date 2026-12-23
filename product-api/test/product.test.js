process.env.NODE_ENV = "test";

const { describe, test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../app");
const config = require("../config/config");
const Product = require("../models/Product");
const Category = require("../models/Category");
const User = require("../models/User");

const API_KEY = process.env.API_KEY;
const TEST_DB_URI =
  process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017/product_db_test";

const sampleProduct = {
  name: "Laptop",
  price: 85000,
  category: "electronics",
  stock: 3,
  sku: "lap-001",
};

const ADMIN = {
  name: "Test Admin",
  email: "admin.test@test.com",
  password: "admin12345",
};

let adminToken;

// ---- Helpers ----
const authHeader = () => ({ Authorization: `Bearer ${adminToken}` });

const createProduct = (data = sampleProduct) =>
  request(app).post("/api/products").set(authHeader()).send(data);

// Category routes abhi API key se chalte hain
const createCategory = (data) =>
  request(app).post("/api/categories").set("x-api-key", API_KEY).send(data);

const registerUser = (data) => request(app).post("/api/auth/register").send(data);

const loginUser = (email, password) =>
  request(app).post("/api/auth/login").send({ email, password });

// Normal (role: user) account banao aur uska token wapas do
const makeUserToken = async (email = "ali.test@test.com") => {
  await registerUser({ name: "Ali Test", email, password: "ali12345" });
  const res = await loginUser(email, "ali12345");
  return res.body.token;
};

// ---- Setup / Cleanup ----
before(async () => {
  if (!API_KEY) {
    throw new Error("API key .env me nahi mili, test file me process.env.API_KEY ka naam check karo");
  }
  if (!config.jwtSecret) {
    throw new Error("JWT_SECRET .env me nahi mila");
  }
  if (!TEST_DB_URI.includes("test")) {
    throw new Error("Test database ke naam me 'test' hona chahiye, asli data bachane ke liye");
  }
  await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 10000 });
  await Product.init();
  await Category.init();
  await User.init();

  // Test admin banao (role sirf server ke andar se admin hota hai)
  await User.deleteMany({});
  await User.create({ ...ADMIN, role: "admin" });
  const login = await loginUser(ADMIN.email, ADMIN.password);
  adminToken = login.body.token;
  if (!adminToken) {
    throw new Error("Test admin ka login nahi hua, auth code check karo");
  }
});

beforeEach(async () => {
  await Product.deleteMany({});
  await Category.deleteMany({});
});

after(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

// =====================================================
// AUTH TESTS (Chapter 6)
// =====================================================
describe("POST /api/auth/register", () => {
  beforeEach(async () => {
    await User.deleteMany({ role: "user" });
  });

  test("sahi data se user ban jata hai (201), password response me nahi", async () => {
    const res = await registerUser({
      name: "Ali Test",
      email: "ali.test@test.com",
      password: "ali12345",
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.role, "user");
    assert.equal(res.body.data.password, undefined);
  });

  test("password database me hash hota hai, seedha nahi", async () => {
    await registerUser({ name: "Ali Test", email: "ali.test@test.com", password: "ali12345" });
    const saved = await User.findOne({ email: "ali.test@test.com" }).select("+password");
    assert.notEqual(saved.password, "ali12345");
    assert.ok(saved.password.startsWith("$2"));
  });

  test("role: admin bhejne par bhi role user hi rehta hai", async () => {
    const res = await registerUser({
      name: "Hacker",
      email: "hacker@test.com",
      password: "hack12345",
      role: "admin",
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.role, "user");
  });

  test("duplicate email par 409 aata hai", async () => {
    const data = { name: "Ali Test", email: "ali.test@test.com", password: "ali12345" };
    await registerUser(data);
    const res = await registerUser(data);
    assert.equal(res.statusCode, 409);
  });

  test("chhote password par 400 aata hai", async () => {
    const res = await registerUser({ name: "Sara", email: "sara@test.com", password: "123" });
    assert.equal(res.statusCode, 400);
  });

  test("ghalat email par 400 aata hai", async () => {
    const res = await registerUser({ name: "Sara", email: "email-nahi", password: "sara12345" });
    assert.equal(res.statusCode, 400);
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await User.deleteMany({ role: "user" });
    await registerUser({ name: "Ali Test", email: "ali.test@test.com", password: "ali12345" });
  });

  test("sahi password par token milta hai", async () => {
    const res = await loginUser("ali.test@test.com", "ali12345");
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.data.email, "ali.test@test.com");
  });

  test("ghalat password par 401 aata hai", async () => {
    const res = await loginUser("ali.test@test.com", "galat12345");
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.token, undefined);
  });

  test("ghalat email aur ghalat password ka message ek jaisa hota hai", async () => {
    const wrongPassword = await loginUser("ali.test@test.com", "galat12345");
    const wrongEmail = await loginUser("koi@nahi.com", "ali12345");
    assert.equal(wrongEmail.statusCode, 401);
    assert.equal(wrongEmail.body.message, wrongPassword.body.message);
  });

  test("token ke andar password nahi hota, sirf id aur role", async () => {
    const res = await loginUser("ali.test@test.com", "ali12345");
    const payload = jwt.decode(res.body.token);
    assert.ok(payload.id);
    assert.equal(payload.role, "user");
    assert.equal(payload.password, undefined);
  });
});

describe("GET /api/auth/me (protect middleware)", () => {
  beforeEach(async () => {
    await User.deleteMany({ role: "user" });
  });

  test("token ke bagair 401 aata hai", async () => {
    const res = await request(app).get("/api/auth/me");
    assert.equal(res.statusCode, 401);
  });

  test("sahi token par apni info milti hai", async () => {
    const token = await makeUserToken();
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.email, "ali.test@test.com");
  });

  test("tampered token par 401 aata hai", async () => {
    const token = await makeUserToken();
    const bad = token.slice(0, -3) + "abc";
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${bad}`);
    assert.equal(res.statusCode, 401);
  });

  test("galat secret se bana token reject hota hai", async () => {
    const fake = jwt.sign({ id: "000000000000000000000000", role: "admin" }, "galat-secret");
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${fake}`);
    assert.equal(res.statusCode, 401);
  });

  test("expire token par 401 aata hai", async () => {
    const admin = await User.findOne({ email: ADMIN.email });
    const expired = jwt.sign(
      { id: admin._id, role: "admin", exp: Math.floor(Date.now() / 1000) - 10 },
      config.jwtSecret
    );
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${expired}`);
    assert.equal(res.statusCode, 401);
    assert.match(res.body.message, /expire/);
  });

  test("user delete ho jaye to uska purana token kaam nahi karta", async () => {
    const token = await makeUserToken();
    await User.deleteOne({ email: "ali.test@test.com" });
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    assert.equal(res.statusCode, 401);
  });
});

describe("Role-based access control (authorize middleware)", () => {
  beforeEach(async () => {
    await User.deleteMany({ role: "user" });
  });

  test("normal user product nahi bana sakta (403)", async () => {
    const token = await makeUserToken();
    const res = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${token}`)
      .send(sampleProduct);
    assert.equal(res.statusCode, 403);
  });

  test("normal user product delete nahi kar sakta (403)", async () => {
    const created = await createProduct();
    const token = await makeUserToken();
    const res = await request(app)
      .delete(`/api/products/${created.body.data._id}`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(res.statusCode, 403);

    const check = await request(app).get(`/api/products/${created.body.data._id}`);
    assert.equal(check.statusCode, 200);
  });

  test("admin product bana sakta hai (201)", async () => {
    const res = await createProduct();
    assert.equal(res.statusCode, 201);
  });

  test("GET sab ke liye khula hai, token ki zaroorat nahi", async () => {
    const res = await request(app).get("/api/products");
    assert.equal(res.statusCode, 200);
  });
});

// =====================================================
// PRODUCT TESTS
// =====================================================
describe("POST /api/products", () => {
  test("token ke bagair 401 aata hai", async () => {
    const res = await request(app).post("/api/products").send(sampleProduct);
    assert.equal(res.statusCode, 401);
  });

  test("sahi data se product ban jata hai (201)", async () => {
    const res = await createProduct();
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.data.name, "Laptop");
    assert.equal(res.body.data.sku, "LAP-001");
    assert.equal(res.body.data.priceWithTax, 99450);
    assert.ok(res.body.data.createdAt);
  });

  test("ghalat data par 400 aur messages aate hain", async () => {
    const res = await createProduct({ price: -5, category: "toys" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.errors.length, 3);
  });

  test("duplicate sku par 409 aata hai", async () => {
    await createProduct();
    const res = await createProduct();
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /pehle se maujood/);
  });

  test("ghalat categoryId par 400 aata hai", async () => {
    const res = await createProduct({ ...sampleProduct, categoryId: "000000000000000000000000" });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Category nahi mili");
  });
});

describe("GET /api/products", () => {
  beforeEach(async () => {
    await createProduct();
    await createProduct({ name: "Mouse", price: 1500, sku: "mou-001" });
  });

  test("sab products wapas aate hain", async () => {
    const res = await request(app).get("/api/products");
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.count, 2);
  });

  test("naam se search chalta hai", async () => {
    const res = await request(app).get("/api/products?name=lap");
    assert.equal(res.body.count, 1);
    assert.equal(res.body.data[0].name, "Laptop");
  });

  test("price se sort chalta hai", async () => {
    const res = await request(app).get("/api/products?sort=price");
    assert.equal(res.body.data[0].name, "Mouse");
  });
});

describe("GET /api/products/:id", () => {
  test("sahi id par product milta hai", async () => {
    const created = await createProduct();
    const res = await request(app).get(`/api/products/${created.body.data._id}`);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.stockStatus, "low stock");
  });

  test("ghalat id format par 400 aata hai", async () => {
    const res = await request(app).get("/api/products/123");
    assert.equal(res.statusCode, 400);
  });

  test("maujood na hone par 404 aata hai", async () => {
    const res = await request(app).get("/api/products/000000000000000000000000");
    assert.equal(res.statusCode, 404);
  });
});

describe("PUT /api/products/:id", () => {
  test("token ke bagair update nahi hota (401)", async () => {
    const created = await createProduct();
    const res = await request(app)
      .put(`/api/products/${created.body.data._id}`)
      .send({ price: 1 });
    assert.equal(res.statusCode, 401);
  });

  test("price update ho jati hai", async () => {
    const created = await createProduct();
    const res = await request(app)
      .put(`/api/products/${created.body.data._id}`)
      .set(authHeader())
      .send({ price: 80000 });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.price, 80000);
    assert.equal(res.body.data.name, "Laptop");
  });

  test("negative price par 400 aata hai", async () => {
    const created = await createProduct();
    const res = await request(app)
      .put(`/api/products/${created.body.data._id}`)
      .set(authHeader())
      .send({ price: -5 });
    assert.equal(res.statusCode, 400);
  });

  test("NoSQL injection wali body par 400 aata hai aur price nahi badalti", async () => {
    const created = await createProduct();
    const id = created.body.data._id;
    const res = await request(app)
      .put(`/api/products/${id}`)
      .set(authHeader())
      .send({ price: { $gt: 0 } });
    assert.equal(res.statusCode, 400);
    const check = await request(app).get(`/api/products/${id}`);
    assert.equal(check.body.data.price, 85000);
  });
});

describe("DELETE /api/products/:id", () => {
  test("token ke bagair delete nahi hota (401)", async () => {
    const created = await createProduct();
    const res = await request(app).delete(`/api/products/${created.body.data._id}`);
    assert.equal(res.statusCode, 401);
  });

  test("delete hone ke baad product nahi milta", async () => {
    const created = await createProduct();
    const id = created.body.data._id;

    const del = await request(app).delete(`/api/products/${id}`).set(authHeader());
    assert.equal(del.statusCode, 200);

    const res = await request(app).get(`/api/products/${id}`);
    assert.equal(res.statusCode, 404);
  });
});

describe("Category aur populate", () => {
  test("product ke saath category ka naam populate hota hai", async () => {
    const cat = await createCategory({ name: "Electronics", description: "Gadgets" });
    assert.equal(cat.statusCode, 201);

    const prod = await createProduct({ ...sampleProduct, categoryId: cat.body.data._id });
    const res = await request(app).get(`/api/products/${prod.body.data._id}`);

    assert.equal(res.body.data.categoryId.name, "Electronics");
  });

  test("duplicate category naam par 409 aata hai", async () => {
    await createCategory({ name: "Electronics" });
    const res = await createCategory({ name: "Electronics" });
    assert.equal(res.statusCode, 409);
  });
});

describe("Aam routes", () => {
  test("ghalat route par 404 aata hai", async () => {
    const res = await request(app).get("/api/product");
    assert.equal(res.statusCode, 404);
  });
});