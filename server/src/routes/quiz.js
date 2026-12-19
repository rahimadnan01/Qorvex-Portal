const q = require("../services/quiz"),
  a = require("../services/attempt"),
  v = require("../validators/quiz");
module.exports = (r) => {
  const path = "/courses/:courseId/quizzes",
    id = "/quizzes/:id",
    attempt = "/attempts/:id";
  r("get", path, "both", null, q.index);
  r("post", path, "admin", v.quiz, q.create);
  r("get", id, "both", null, q.detail);
  r("patch", id, "admin", v.quiz.partial(), q.update);
  r("delete", id, "admin", null, q.remove);
  r("post", id + "/questions", "admin", v.question, q.add);
  r("post", id + "/questions/import", "admin", v.bulk, q.add);
  r("put", id + "/questions/reorder", "admin", v.order, q.reorder);
  r("patch", "/questions/:id", "admin", v.question, q.edit);
  r("delete", "/questions/:id", "admin", null, q.edit);
  r("post", id + "/attempts", "student", null, a.start);
  r("get", attempt, "student", null, a.fetch);
  r("patch", attempt + "/answers", "student", v.answers, a.save);
  r("post", attempt + "/submit", "student", null, a.submit);
  r("get", attempt + "/result", "student", null, a.result);
  r("patch", attempt + "/grade", "admin", v.grade, a.manual);
};
