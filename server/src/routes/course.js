const { z, str, email } = require("../utils/api"),
  c = require("../services/course");
const course = z.strictObject({
  title: str,
  description: z.string().max(8000).optional(),
  enrollmentMode: z.enum(["code", "open", "approval"]).optional(),
});
module.exports = (r) => {
  r("post", "/courses", "admin", course, c.create);
  r("get", "/courses", "admin", null, c.list);
  for (const path of ["mine", "available"])
    r("get", "/courses/" + path, "student", null, c.list);
  r("get", "/courses/:id", "both", null, (req) => c.access(req, req.params.id));
  r(
    "patch",
    "/courses/:id",
    "admin",
    course
      .partial()
      .extend({
        regenerate: z.boolean().optional(),
        status: z.enum(["active", "archived"]).optional(),
      }),
    c.edit,
  );
  r("delete", "/courses/:id", "admin", null, c.archive);
  r("delete", "/courses/:id/permanent", "admin", null, c.remove);
  r(
    "post",
    "/courses/:id/enroll",
    "student",
    z.strictObject({ code: str.optional() }),
    c.enroll,
  );
  r("get", "/courses/:id/students", "admin", null, c.students);
  r(
    "post",
    "/courses/:id/students",
    "admin",
    z.strictObject({ email }),
    c.enroll,
  );
  r(
    "patch",
    "/enrollments/:id",
    "admin",
    z.strictObject({ status: z.enum(["active", "removed"]) }),
    c.status,
  );
};
