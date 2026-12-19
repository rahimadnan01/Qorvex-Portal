// Keep standard regression tests away from developer cloud and email accounts.
Object.assign(process.env, {
  MONGODB_URI: "",
  CLOUDINARY_URL: "",
  SMTP_HOST: "",
});
process.env.JWT_ACCESS_SECRET = require("crypto")
  .randomBytes(40)
  .toString("hex");
process.env.ADMIN_EMAIL = "teacher@test.example";
process.env.ADMIN_PASSWORD =
  require("crypto").randomBytes(18).toString("hex") + "Z9";
process.env.ADMIN_NAME = "Test Teacher";
const request = require("supertest"),
  app = require("../src/app");

let mongo, server;
jest.setTimeout(90000);
const api = (method, path, token) =>
  request(server)
    [method]("/api/v1" + path)
    .set("Authorization", "Bearer " + (token || ""));
const credentials = (email) => ({
  email,
  password: process.env.ADMIN_PASSWORD,
});
const register = async (email) =>
  (
    await api("post", "/auth/register")
      .send({ ...credentials(email), name: "Test Student" })
      .expect(201)
  ).body.data;
const state = { api, credentials, register };
beforeAll(async () => {
  mongo = await require("../src/config/local")();
  await require("../src/config/db")(mongo.getUri());
  server = app.listen(0, "127.0.0.1");
  await require("../src/scripts/seedAdmin")();
  const admin = await api("post", "/auth/login")
    .send(credentials(process.env.ADMIN_EMAIL))
    .expect(200);
  state.admin = admin.body.data.accessToken;
  state.student = await register("one@test.example");
  state.other = await register("two@test.example");
});
afterAll(async () => {
  server?.close();
  await require("mongoose").disconnect();
  await mongo?.stop();
});
module.exports = state;
