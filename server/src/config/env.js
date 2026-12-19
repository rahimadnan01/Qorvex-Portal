require("dotenv").config({ path: "server/.env", quiet: true });
const env = process.env;
if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.length < 32)
  throw Error("Set JWT_ACCESS_SECRET in server/.env (32+ characters)");
module.exports = env;
