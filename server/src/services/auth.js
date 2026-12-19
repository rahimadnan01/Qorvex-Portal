const env = require("../config/env"),
  jwt = require("jsonwebtoken"),
  bcrypt = require("bcrypt"),
  crypto = require("crypto");
const { User, RefreshToken: Token, Failure } = require("../models");
const { check } = require("../utils/api");
const timing = require("node:diagnostics_channel").channel(
  "portal.login.timing",
);
const batch = require("../utils/batch");
// Batch only fresh database reads. Passwords and verification results never
// enter the queue, and the failure key remains specific to the email and IP.
const loginRecords = batch(async (entries) => {
  const [users, failures] = await Promise.all([
    User.find({
      email: { $in: entries.map(({ email }) => email) },
      isActive: true,
    })
      .select("email name role tokenVersion +passwordHash")
      .lean(),
    Failure.find({ key: { $in: entries.map(({ key }) => key) } })
      .select("key count until")
      .lean(),
  ]);
  const byEmail = new Map(users.map((user) => [user.email, user]));
  const byKey = new Map(failures.map((failure) => [failure.key, failure]));
  return entries.map(({ email, key }) => ({
    user: byEmail.get(email),
    failure: byKey.get(key),
  }));
});
const hash = (value) =>
  crypto
    .createHash("sha256")
    .update(value || "")
    .digest("hex");
const random = () => crypto.randomBytes(64).toString("hex");
const cookie = {
  path: "/api/v1/auth",
  secure: env.NODE_ENV === "production",
  sameSite: "lax",
  httpOnly: true,
};
const ttl = Number(env.REFRESH_TOKEN_DAYS || 7) * 86400000;
const profile = ({ _id, email, name, role }) => ({ _id, email, name, role });
async function revoke(id) {
  await User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });
  await Token.updateMany(
    { user: id, revokedAt: null },
    { revokedAt: new Date() },
  );
}
async function storeSession(user, req, raw) {
  await Token.create({
    user: user._id,
    version: user.tokenVersion,
    tokenHash: hash(raw),
    expiresAt: new Date(Date.now() + ttl),
    userAgent: req.get("User-Agent"),
    ip: req.ip,
  });
}
function sendSession(user, res, raw) {
  res.cookie("refresh", raw, { ...cookie, maxAge: ttl });
  return {
    user: profile(user),
    accessToken: jwt.sign(
      {
        sub: String(user._id),
        role: user.role,
        tokenVersion: user.tokenVersion,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: env.JWT_ACCESS_EXPIRES || "15m" },
    ),
  };
}
async function issue(user, req, res, raw = random()) {
  await storeSession(user, req, raw);
  return sendSession(user, res, raw);
}
exports.register = async (req, res) => {
  const { email, name, password } = req.body;
  return issue(
    await User.create({
      email,
      name,
      passwordHash: await bcrypt.hash(password, 12),
    }),
    req,
    res,
  );
};
exports.login = async (req, res) => {
  const started = performance.now();
  const { email, password } = req.body,
    key = hash(email + "|" + req.ip),
    now = new Date();
  const { failure, user } = await loginRecords({ email, key });
  if (failure && failure.until <= now)
    await Failure.deleteOne({ key, until: { $lte: now } });
  check(
    !(failure && failure.until > now && failure.count >= 5),
    429,
    "Try again in 15 minutes",
  );
  const fetched = performance.now();
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    await Failure.updateOne(
      { key },
      { $inc: { count: 1 }, until: new Date(Date.now() + 900000) },
      { upsert: true },
    );
    check(false, 401, "Invalid email or password");
  }
  const checked = performance.now();
  const raw = random();
  const [, current] = await Promise.all([
    storeSession(user, req, raw),
    User.updateOne(
      { _id: user._id, isActive: true, tokenVersion: user.tokenVersion },
      { $max: { lastLoginAt: now } },
    ),
    failure &&
      Failure.deleteOne({ key, _id: failure._id, count: failure.count }),
  ]);
  // A password change, sign-out-all or suspension may have occurred in the queue.
  if (!current.matchedCount) {
    await Token.deleteOne({ tokenHash: hash(raw) });
    check(false, 401, "Invalid email or password");
  }
  const session = sendSession(user, res, raw);
  if (timing.hasSubscribers)
    timing.publish({
      lookup: fetched - started,
      verify: checked - fetched,
      session: performance.now() - checked,
    });
  return session;
};
exports.refresh = async (req, res) => {
  // New visitors have no session to restore. Avoid two Atlas reads before
  // the sign-in screen renders, without bypassing rotation or replay checks.
  const cookieValue = req.cookies.refresh;
  check(
    typeof cookieValue === "string" && /^[0-9a-f]{128}$/.test(cookieValue),
    401,
    "Session expired",
  );
  const raw = random(),
    tokenHash = hash(cookieValue);
  const old = await Token.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: new Date() } },
    { revokedAt: new Date(), replacedByTokenHash: hash(raw) },
  );
  if (!old) {
    const reused = await Token.findOne({ tokenHash, revokedAt: { $ne: null } });
    if (reused) await revoke(reused.user);
    check(false, 401, "Session expired");
  }
  const user = await User.findOne({
    _id: old.user,
    tokenVersion: old.version,
    isActive: true,
  });
  check(user, 401, "Session expired");
  return issue(user, req, res, raw);
};
exports.logout = async (req, res) => {
  await Token.updateOne(
    { tokenHash: hash(req.cookies.refresh) },
    { revokedAt: new Date() },
  );
  res.clearCookie("refresh", cookie);
};
exports.all = async (req, res) => {
  await revoke(req.user._id);
  res.clearCookie("refresh", cookie);
};
exports.me = (req) => profile(req.user);
exports.profile = async (req) =>
  profile(await User.findByIdAndUpdate(req.user._id, req.body, { new: true }));
exports.change = async (req, res) => {
  const user = await User.findById(req.user._id).select("+passwordHash");
  check(
    await bcrypt.compare(req.body.currentPassword, user.passwordHash),
    400,
    "Incorrect current password",
  );
  await User.updateOne(
    { _id: user.id },
    {
      passwordHash: await bcrypt.hash(req.body.password, 12),
      $unset: { resetHash: 1, resetUntil: 1 },
    },
  );
  await exports.all(req, res);
};
exports.forgot = async (req) => {
  check(
    env.SMTP_HOST,
    503,
    "Email is not configured. Contact your instructor.",
  );
  const token = random(),
    user = await User.findOneAndUpdate(
      { email: req.body.email, isActive: true },
      { resetHash: hash(token), resetUntil: new Date(Date.now() + 1800000) },
    );
  if (user)
    await require("nodemailer")
      .createTransport({
        host: env.SMTP_HOST,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      })
      .sendMail({
        from: env.SMTP_USER,
        to: user.email,
        subject: "Reset your Orbit password",
        text: env.CLIENT_URL + "/forgot-password#" + token,
      });
};
exports.reset = async (req) => {
  const user = await User.findOneAndUpdate(
    { resetHash: hash(req.body.token), resetUntil: { $gt: new Date() } },
    {
      passwordHash: await bcrypt.hash(req.body.password, 12),
      $unset: { resetHash: 1, resetUntil: 1 },
    },
  );
  check(user, 400, "Expired or invalid link");
  await revoke(user.id);
};
exports.revoke = revoke;
exports.hash = hash;
