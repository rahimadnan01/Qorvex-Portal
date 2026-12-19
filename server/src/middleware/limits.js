const rate = require("express-rate-limit");
const { createHash } = require("node:crypto");
function quota(limit, keyGenerator, windowMs = 900000) {
  return rate({
    windowMs,
    limit,
    keyGenerator,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(
        Object.assign(Error("Too many requests. Please try again later."), {
          status: 429,
        }),
      ),
  });
}
// Only use a stable subject from a verified JWT, never an arbitrary header.
const account = (req) => req.claims.sub;
exports.general = quota(300, account);
exports.autosave = quota(90, account, 60000);
exports.invalid = quota(300, (req) => req.ip);
const routeIp = (req) => req.ip + ":" + req.route.path;
const publicIp = quota(
  (req) => (req.route.path === "/auth/refresh" ? 600 : 150),
  routeIp,
);
const identity = quota(10, (req) => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  return routeIp(req) + ":" + createHash("sha256").update(email).digest("hex");
});
exports.publicGuards = (path) =>
  ["/auth/login", "/auth/register", "/auth/forgot"].includes(path)
    ? [publicIp, identity]
    : [publicIp];
