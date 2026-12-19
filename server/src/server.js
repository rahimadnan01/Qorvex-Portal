const env = require("./config/env"),
  app = require("./app");
async function start() {
  let local;
  if (!env.MONGODB_URI && env.NODE_ENV === "development")
    local = await require("./config/local")(true);
  await require("./config/db")(env.MONGODB_URI || local?.getUri("portal"));
  if (local && env.ADMIN_EMAIL) await require("./scripts/seedAdmin")();
  const job = require("node-cron").schedule(
    "* * * * *",
    () =>
      require("./services/attempt")
        .expire()
        .catch((e) => console.error("Expiry job failed", e.name)),
    { noOverlap: true },
  );
  const server = app.listen(
    env.PORT || 5000,
    local ? "127.0.0.1" : "0.0.0.0",
    () => console.log("Portal API ready"),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () =>
      server.close(async () => {
        job.stop();
        await require("mongoose").disconnect();
        await local?.stop({ doCleanup: false });
        process.exit(0);
      }),
    );
}
start().catch((e) => {
  console.error("Startup failed", e.name, e.code);
  process.exit(1);
});
