const env = require("./config/env"),
  express = require("express"),
  app = express(),
  router = express.Router(),
  log = require("pino")({ enabled: env.NODE_ENV !== "test" });
const { check } = require("./utils/api");
if (env.NODE_ENV === "production")
  app.set("trust proxy", Number(env.TRUST_PROXY || 1));
// Platform health probes can arrive over the internal HTTP network.
app.get("/healthz", (req, res) => {
  const ready = require("mongoose").connection.readyState === 1;
  res
    .set("Cache-Control", "no-store")
    .status(ready ? 200 : 503)
    .json({ ready });
});
app.use(
  require("helmet")(),
  (req, res, next) => {
    check(env.NODE_ENV !== "production" || req.secure, 403, "HTTPS required");
    check(!req.get("origin") || req.get("origin") === env.CLIENT_URL);
    res.set("Cache-Control", "no-store");
    next();
  },
  require("cors")({ origin: env.CLIENT_URL, credentials: true }),
  require("morgan")(":method :status :response-time ms", {
    stream: { write: (m) => log.info(m.trim()) },
  }),
  express.json({ limit: "1mb" }),
  require("cookie-parser")(),
  require("express-mongo-sanitize")(),
  require("hpp")(),
);
for (const mod of ["auth", "stats", "quiz", "work", "course"])
  require("./routes/" + mod)(require("./controllers")(router));
app.use("/api/v1", router);
if (env.SERVE_CLIENT === "true") {
  const dist = require("path").resolve("client/dist");
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(dist + "/index.html"));
}
app.use((req, res, next) =>
  next(Object.assign(Error("Not found"), { status: 404 })),
);
app.use((e, req, res, next) => {
  const status =
    e.code === 11000
      ? 409
      : e.name === "ZodError" || e.name === "ValidationError"
        ? 422
        : e.name === "MulterError"
          ? 413
          : e.status || 500;
  if (status >= 500)
    log.error({ name: e.name, code: e.code, route: req.route?.path });
  const code =
    {
      400: "BAD_REQUEST",
      401: "UNAUTHORIZED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
      413: "FILE_LIMIT",
      422: "VALIDATION_ERROR",
      429: "RATE_LIMIT",
      500: "INTERNAL_ERROR",
      503: "UNAVAILABLE",
    }[status] || "ERROR";
  res.status(status).json({
    success: false,
    error: {
      code,
      message:
        status === 500
          ? "Something went wrong"
          : status === 409
            ? "Record already exists or has changed"
            : e.issues?.[0]?.message || e.message,
      details:
        e.issues?.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })) || [],
    },
  });
});
module.exports = app;
