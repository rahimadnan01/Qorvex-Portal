const env = require("./config/env");
if (env.NODE_ENV !== "development")
  throw Error("Preview requires development settings.");
// Preview always uses isolated local storage, even on a configured workstation.
env.MONGODB_URI = "";
env.CLOUDINARY_URL = "";
env.SMTP_HOST = "";
env.SERVE_CLIENT = "true";
env.PORT = env.PREVIEW_PORT || "5174";
env.CLIENT_URL = "http://127.0.0.1:" + env.PORT;
require("./server");
