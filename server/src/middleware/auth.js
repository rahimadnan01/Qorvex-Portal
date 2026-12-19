const { User } = require("../models"),
  { wrap, check } = require("../utils/api");
const batch = require("../utils/batch");
const { invalid } = require("./limits");
const activeUser = batch(async (ids) => {
  const users = await User.find({ _id: { $in: ids }, isActive: true })
    .select("name email role tokenVersion isActive")
    .lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return ids.map((id) => byId.get(id));
});
exports.verifyToken = (req, res, next) => {
  try {
    req.claims = require("jsonwebtoken").verify(
      (req.get("Authorization") || "").replace(/^Bearer /, ""),
      process.env.JWT_ACCESS_SECRET,
      { algorithms: ["HS256"] },
    );
  } catch {
    return invalid(req, res, (err) =>
      next(err || Object.assign(Error("Please sign in"), { status: 401 })),
    );
  }
  next();
};
exports.authenticate = wrap(async (req, res, next) => {
  req.user = await activeUser(req.claims.sub);
  check(
    req.user && req.user.tokenVersion === req.claims.tokenVersion,
    401,
    "Session expired",
  );
  req.admin = req.user.role === "admin";
  next();
});
exports.authorize = (...roles) =>
  wrap(async (req, res, next) => {
    check(roles.includes(req.user.role));
    next();
  });
