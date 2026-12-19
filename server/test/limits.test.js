const express = require("express"),
  request = require("supertest");
const limits = require("../src/middleware/limits");
const app = express();
app.use(express.json());
const done = (req, res) => res.sendStatus(204);
app.post("/auth/login", ...limits.publicGuards("/auth/login"), done);
// Synthetic subjects simulate the output of verifyToken in these limiter-only tests.
app.use((req, res, next) => {
  req.claims = { sub: req.get("test-user") };
  next();
});
app.get("/general", limits.general, done);
app.patch("/save", limits.autosave, done);
app.use((err, req, res, next) => res.sendStatus(err.status || 500));
let server, api;
beforeAll(() => {
  server = app.listen(0, "127.0.0.1");
  api = request(server);
});
afterAll(() => {
  server.close();
});
jest.setTimeout(60000);
test("50 different logins can share an IP, normalized identities still have limits", async () => {
  const login = (email) => api.post("/auth/login").send({ email });
  await Promise.all(
    Array.from({ length: 50 }, (_, i) =>
      login(i + "@example.test").expect(204),
    ),
  );
  for (let i = 0; i < 9; i++) await login(" 0@EXAMPLE.TEST ").expect(204);
  await login("0@example.test").expect(429);
  await login("1@example.test").expect(204);
});
test("autosave cap is per subject and separate from general requests", async () => {
  const save = (id) => api.patch("/save").set("test-user", id);
  await Promise.all(Array.from({ length: 90 }, () => save("a").expect(204)));
  await save("a").expect(429);
  await save("b").expect(204);
  await api.get("/general").set("test-user", "a").expect(204);
});
