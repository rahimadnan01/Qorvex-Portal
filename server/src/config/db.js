const mongoose = require("mongoose");
module.exports = async (uri) => {
  // Optional process-local override for hosts that cannot resolve Atlas SRV records.
  if (uri?.startsWith("mongodb+srv://") && process.env.MONGODB_DNS_SERVERS) {
    require("node:dns").setServers(
      process.env.MONGODB_DNS_SERVERS.split(",").map((s) => s.trim()),
    );
  }
  for (let i = 0; i < 4; i++) {
    try {
      await mongoose.connect(uri, {
        maxPoolSize: 50,
        minPoolSize: uri.startsWith("mongodb+srv://") ? 10 : 0,
        maxConnecting: 6,
        serverSelectionTimeoutMS: 5000,
      });
      await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
      return;
    } catch (err) {
      if (i === 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
};
