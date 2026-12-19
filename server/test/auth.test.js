const state = require("./setup");
const { api, credentials } = state;
test("new visitors skip session lookups and receive no credentials", async () => {
  const { RefreshToken } = require("../src/models");
  const read = jest.spyOn(RefreshToken, "findOne");
  const rotate = jest.spyOn(RefreshToken, "findOneAndUpdate");
  try {
    for (const cookie of ["", "refresh=bad"]) {
      const res = await api("post", "/auth/refresh")
        .set("Cookie", cookie)
        .expect(401);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
    expect(read).not.toHaveBeenCalled();
    expect(rotate).not.toHaveBeenCalled();
  } finally {
    read.mockRestore();
    rotate.mockRestore();
  }
});
test("concurrent lookups preserve identity, lockouts and separate bcrypt checks", async () => {
  const { User, Failure } = require("../src/models");
  const { hash } = require("../src/services/auth");
  const bcrypt = require("bcrypt");
  const crypto = require("node:crypto");
  const rows = await Promise.all(
    ["active", "locked", "inactive", "second"].map(async (name) => {
      const email = name + "@batch.example";
      const password = "A9" + crypto.randomBytes(20).toString("hex");
      const passwordHash = await bcrypt.hash(password, 12);
      await User.create({
        email,
        passwordHash,
        name,
        isActive: name !== "inactive",
      });
      return { email, password };
    }),
  );
  const [active, locked, inactive, second] = rows;
  await Failure.create({
    key: hash(locked.email + "|127.0.0.1"),
    count: 5,
    until: new Date(Date.now() + 900000),
  });
  const login = (data) => api("post", "/auth/login").send(data);
  const compare = jest.spyOn(bcrypt, "compare");
  try {
    const [first, blocked, disabled, other, wrong] = await Promise.all([
      login(active).expect(200),
      login(locked).expect(429),
      login(inactive).expect(401),
      login(second).expect(200),
      login({ ...second, password: active.password }).expect(401),
    ]);
    expect(compare).toHaveBeenCalledTimes(3);
    expect(first.body.data.user.email).toBe(active.email);
    expect(other.body.data.user.email).toBe(second.email);
    for (const r of [blocked, disabled, wrong])
      expect(r.headers["set-cookie"]).toBeUndefined();
  } finally {
    compare.mockRestore();
  }
});
test("revocation during password verification prevents session delivery", async () => {
  const bcrypt = require("bcrypt");
  const { User, RefreshToken } = require("../src/models");
  const { user } = state.other;
  const count = await RefreshToken.countDocuments({ user: user._id });
  const original = bcrypt.compare;
  const compare = jest
    .spyOn(bcrypt, "compare")
    .mockImplementationOnce(async (...args) => {
      const ok = await original(...args);
      await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
      return ok;
    });
  try {
    const r = await api("post", "/auth/login")
      .send(credentials(user.email))
      .expect(401);
    expect(r.headers["set-cookie"]).toBeUndefined();
    expect(await RefreshToken.countDocuments({ user: user._id })).toBe(count);
  } finally {
    compare.mockRestore();
  }
});
test("token digest is stable and does not retain the raw value", () => {
  const { hash } = require("../src/services/auth");
  expect(hash("example")).toHaveLength(64);
  expect(hash("example")).toBe(hash("example"));
  expect(hash("example")).not.toEqual(hash("other"));
});
test("reject role injection and weak password", async () => {
  await api("post", "/auth/register")
    .send({ ...credentials("bad@test.example"), role: "admin", name: "Name" })
    .expect(422);
  await api("post", "/auth/register")
    .send({ email: "bad@test.example", password: "short", name: "Name" })
    .expect(422);
  await api("get", "/auth/me").expect(401);
});
test("replayed cookie revokes all sessions", async () => {
  const r = await api("post", "/auth/login")
    .send(credentials(state.student.user.email))
    .expect(200);
  const cookie = r.headers["set-cookie"][0].split(";")[0];
  const rotate = () => api("post", "/auth/refresh").set("Cookie", cookie);
  const fresh = await rotate().expect(200);
  expect(fresh.body.data.user.passwordHash).toBeUndefined();
  await api("get", "/auth/me", fresh.body.data.accessToken).expect(200);
  await rotate().expect(401);
  await api("get", "/auth/me", state.student.accessToken).expect(401);
  await api("get", "/auth/me", fresh.body.data.accessToken).expect(401);
});
