const s = require("../services/stats"),
  { z } = require("../utils/api");
module.exports = (r) => {
  for (const [path, fn] of Object.entries({
    "/admin/overview": s.overview,
    "/admin/students": s.students,
    "/admin/students/:id/progress": s.progress,
    "/courses/:id/gradebook": s.book,
    "/quizzes/:id/attempts": s.attempts,
    "/quizzes/:id/analytics": s.analytics,
    "/quizzes/:id/export": s.export,
  }))
    r("get", path, "admin", null, fn);
  r(
    "patch",
    "/admin/students/:id",
    "admin",
    z.strictObject({ isActive: z.boolean() }),
    s.toggle,
  );
  r("get", "/me/dashboard", "student", null, s.dashboard);
};
