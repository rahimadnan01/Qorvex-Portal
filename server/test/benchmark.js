require("./isolated")(async (server) => {
  const request = require("supertest")(server);
  const api = (method, path, token) =>
    request[method]("/api/v1" + path).set("Authorization", "Bearer " + token);
  const user = await require("../src/models").User.findOne({ role: "admin" });
  const count = await require("./load")({ api, student: { user } });
  require("assert").strictEqual(count, 50);
  console.log("Verified all 50 scores");
});
