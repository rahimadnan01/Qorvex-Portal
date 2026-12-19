const request = require("supertest");
const crypto = require("node:crypto");
Object.assign(process.env, {
  NODE_ENV: "production",
  SERVE_CLIENT: "true",
  CLIENT_URL: "https://portal.example",
  JWT_ACCESS_SECRET: crypto.randomBytes(48).toString("hex"),
  CLOUDINARY_URL: "",
  MONGODB_URI: "",
  SMTP_HOST: "",
});
const app = require("../src/app"),
  m = require("mongoose");
jest.setTimeout(90000);
let local;
beforeAll(async () => {
  await request(app).get("/healthz").expect(503);
  local = await require("../src/config/local")();
  await require("../src/config/db")(local.getUri());
});
afterAll(async () => {
  await m.disconnect();
  await local?.stop();
});
test("readiness, HTTPS, origin checks and secure session cookie behind proxy", async () => {
  await request(app).get("/healthz").expect(200);
  await request(app).get("/api/v1/auth/me").expect(403);
  const https = { "X-Forwarded-Proto": "https" };
  await request(app).get("/api/v1/auth/me").set(https).expect(401);
  await request(app)
    .post("/api/v1/auth/register")
    .set(https)
    .set("Origin", "https://untrusted.example")
    .expect(403);
  const r = await request(app)
    .post("/api/v1/auth/register")
    .set(https)
    .set("Origin", process.env.CLIENT_URL)
    .send({
      name: "Test User",
      email: "user@example.test",
      password: "Z7" + crypto.randomBytes(16).toString("hex"),
    })
    .expect(201);
  for (const attribute of [
    "Secure",
    "HttpOnly",
    "SameSite=Lax",
    "Path=/api/v1/auth",
  ])
    expect(r.headers["set-cookie"][0]).toContain(attribute);
});
test("reset link is single-use and invalidates existing sessions with simulated mail", async () => {
  const email = "reset@example.test";
  const generate = () => "X9" + crypto.randomBytes(16).toString("hex");
  const call = (path) =>
    request(app)
      .post("/api/v1/auth/" + path)
      .set("X-Forwarded-Proto", "https");
  const initial = await call("register")
    .send({ email, name: "Reset Test", password: generate() })
    .expect(201);
  await call("forgot").send({ email }).expect(503);
  const sendMail = jest.fn().mockResolvedValue({});
  const mock = jest
    .spyOn(require("nodemailer"), "createTransport")
    .mockReturnValue({ sendMail });
  process.env.SMTP_HOST = "mail.example.test";
  try {
    await call("forgot").send({ email }).expect(200);
    const link = new URL(sendMail.mock.calls[0][0].text);
    expect(link.origin).toBe(process.env.CLIENT_URL);
    const password = generate();
    const body = { token: link.hash.slice(1), password };
    await call("reset").send(body).expect(200);
    await call("reset").send(body).expect(400);
    await request(app)
      .get("/api/v1/auth/me")
      .set("X-Forwarded-Proto", "https")
      .set("Authorization", "Bearer " + initial.body.data.accessToken)
      .expect(401);
    await call("login").send({ email, password }).expect(200);
  } finally {
    mock.mockRestore();
    process.env.SMTP_HOST = "";
  }
});
