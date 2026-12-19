const w = require("../services/work"),
  v = require("../validators/work"),
  { Resource, Assignment } = require("../models"),
  { upload } = require("../services/file");
module.exports = (r) => {
  for (const [key, model] of [
    ["resource", Resource],
    ["assignment", Assignment],
  ]) {
    const path = "/" + key + "s",
      id = path + "/:id",
      collection = "/courses/:courseId" + path,
      c = w.collection(model);
    r("get", collection, "both", null, c.index);
    r("post", collection, "admin", v[key], c.create, upload);
    r("get", id, "both", null, (req) => c.read(req));
    r("patch", id, "admin", v[key].partial(), c.edit, upload);
    r("delete", id, "admin", null, c.remove);
    r("get", id + "/files/:fileId/url", "both", null, c.download);
  }
  r("get", "/assignments/:id/submission", "student", null, w.mine);
  r(
    "put",
    "/assignments/:id/submission",
    "student",
    v.submit,
    w.submit,
    upload,
  );
  r("get", "/assignments/:id/submissions", "admin", null, w.submissions);
  r("patch", "/submissions/:id/review", "admin", v.review, w.review);
  r("get", "/submissions/:id/download/:fileId", "admin", null, w.download);
  r("get", "/submissions/:id/files/:fileId/url", "student", null, w.download);
};
