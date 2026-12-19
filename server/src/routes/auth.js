const a = require("../services/auth"),
  v = require("../validators/auth");
module.exports = (r) => {
  for (const key of ["register", "login", "refresh", "forgot", "reset"])
    r("post", "/auth/" + key, "public", v[key], a[key]);
  r("post", "/auth/logout", "public", null, a.logout);
  r("post", "/auth/logout-all", "both", null, a.all);
  r("get", "/auth/me", "both", null, a.me);
  r("patch", "/auth/me", "both", v.profile, a.profile);
  r("patch", "/auth/change-password", "both", v.change, a.change);
};
