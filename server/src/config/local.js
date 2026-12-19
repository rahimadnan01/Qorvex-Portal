const { MongoMemoryServer } = require("mongodb-memory-server-core");
const fs = require("node:fs"),
  path = require("node:path");
module.exports = async (persist = false) => {
  const dbPath = path.resolve(".local/db");
  if (persist) fs.mkdirSync(dbPath, { recursive: true });
  return MongoMemoryServer.create({
    binary: { downloadDir: path.resolve(".local/bin"), version: "7.0.14" },
    instance: persist ? { dbPath, storageEngine: "wiredTiger" } : {},
  });
};
