const crypto = require("crypto");
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_ACCESS_SECRET: crypto.randomBytes(48).toString("hex"),
  ADMIN_EMAIL: "admin@orbit.example",
  ADMIN_NAME: "Instructor",
  ADMIN_PASSWORD: "A9" + crypto.randomBytes(18).toString("hex"),
  CLOUDINARY_URL: "",
  SMTP_HOST: "",
});
module.exports = async function isolated(fn) {
  const mongo = await require("../src/config/local")();
  let server;
  try {
    const app = require("../src/app");
    await require("../src/config/db")(mongo.getUri());
    await require("../src/scripts/seedAdmin")();
    const outer = require("express")();
    outer.use("/api", (req, res, next) => {
      req.url = "/api" + req.url;
      app(req, res, next);
    });
    outer.use(require("express").static("client/dist"));
    outer.get("*", (req, res) =>
      res.sendFile(require("path").resolve("client/dist/index.html")),
    );
    server = outer.listen(0, "127.0.0.1");
    await require("events").once(server, "listening");
    process.env.CLIENT_URL = "http://127.0.0.1:" + server.address().port;
    await fn(server, process.env.CLIENT_URL);
  } finally {
    server?.close();
    await require("mongoose").disconnect();
    await mongo.stop();
  }
};
