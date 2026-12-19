const {
  Course,
  Enrollment,
  User,
  Quiz,
  Attempt,
  Assignment,
  Submission,
} = require("../models");
const { list, check, search } = require("../utils/api"),
  { ids } = require("./course"),
  { visible } = require("./work");
const objectId = (id) => new (require("mongoose").Types.ObjectId)(id);
const csv = (res, rows) =>
  res
    .attachment("scores.csv")
    .type("text/csv")
    .send(
      rows
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                String(v ?? "")
                  .replace(/^[\s]*[=+@-]/, (m) => "'" + m)
                  .replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
    );
exports.overview = async () => {
  const now = new Date();
  const [students, courses, pending, running, deadlines, counts] =
    await Promise.all([
      User.countDocuments({ role: "student" }),
      Course.find({ status: "active" }).select("title").lean(),
      Submission.countDocuments({ status: "submitted" }),
      Quiz.countDocuments({
        isPublished: true,
        startAt: { $lte: now },
        endAt: { $gt: now },
      }),
      Assignment.find({ ...visible(), dueAt: { $gte: now } })
        .sort("dueAt")
        .limit(8)
        .lean(),
      Enrollment.aggregate([
        { $match: { status: "active" } },
        { $group: { _id: "$course", total: { $sum: 1 } } },
      ]),
    ]);
  const totals = new Map(counts.map((c) => [String(c._id), c.total]));
  return {
    students,
    courses: courses.map((c) => ({
      ...c,
      total: totals.get(String(c._id)) || 0,
    })),
    pending,
    running,
    deadlines,
  };
};
exports.dashboard = async (req) => {
  const student = req.user._id,
    course = { $in: await ids(student) };
  const [done, used, courses, feedback] = await Promise.all([
    Submission.distinct("assignment", { student, course }),
    Attempt.aggregate([
      { $match: { student, status: { $ne: "in_progress" } } },
      { $group: { _id: "$quiz", n: { $sum: 1 } } },
    ]),
    Course.find({ _id: course }).select("title description").lean(),
    Submission.find({ course, student, reviewedAt: { $ne: null } })
      .select("assignment marks feedback")
      .populate("assignment", "title")
      .sort("-reviewedAt")
      .limit(6)
      .lean(),
  ]);
  const deadlines = await Assignment.find({
    ...visible(),
    _id: { $nin: done },
    course,
    dueAt: { $gte: new Date() },
  })
    .select("title dueAt course")
    .sort("dueAt")
    .limit(8)
    .lean();
  const counts = new Map(used.map((u) => [String(u._id), u.n]));
  const quizzes = (
    await Quiz.find({ course, isPublished: true, endAt: { $gt: new Date() } })
      .sort("endAt")
      .lean()
  )
    .filter((q) => (counts.get(String(q._id)) || 0) < q.maxAttempts)
    .slice(0, 8);
  return { courses, deadlines, quizzes, feedback };
};
exports.students = (req) =>
  list(
    req,
    User,
    { role: "student" },
    ["name", "email"],
    "name email isActive lastLoginAt",
  );
exports.toggle = async (req) => {
  const user = await User.findOneAndUpdate(
    { _id: req.params.id, role: "student" },
    req.body,
    { new: true },
  ).select("name email isActive");
  check(user, 404, "Student not found");
  if (!user.isActive) await require("./auth").revoke(user.id);
  return user;
};
exports.progress = async (req) => {
  const student = req.params.id,
    user = await User.findOne({ _id: student, role: "student" })
      .select("name email isActive")
      .lean();
  check(user, 404, "Student not found");
  return {
    user,
    courses: await Enrollment.find({ student, status: "active" })
      .populate("course", "title")
      .lean(),
    assignments: await Submission.find({ student })
      .select("assignment marks status")
      .populate("assignment", "title maxMarks")
      .lean(),
    quizzes: await Attempt.find({ student })
      .select("quiz score status")
      .populate("quiz", "title totalMarks")
      .lean(),
  };
};
exports.attempts = async (req) => {
  const filter = { quiz: req.params.id };
  if (req.filters.q)
    filter.student = {
      $in: await User.distinct("_id", { name: search(req.filters.q) }),
    };
  return list(
    { ...req, filters: { ...req.filters, q: "" } },
    Attempt,
    filter,
  ).populate("student", "name email");
};
exports.analytics = async (req) => {
  const quiz = objectId(req.params.id);
  const results = await Attempt.aggregate([
    { $match: { quiz, status: { $ne: "in_progress" } } },
    { $unwind: "$answers" },
    {
      $group: {
        _id: "$answers.question",
        total: { $sum: 1 },
        correct: {
          $sum: { $cond: [{ $gt: ["$answers.marksAwarded", 0] }, 1, 0] },
        },
      },
    },
  ]);
  return results;
};
exports.export = async (req, res) => {
  const rows = await Attempt.find({ quiz: req.params.id })
    .select("student score attemptNo status")
    .populate("student", "name email")
    .lean();
  return csv(res, [
    ["Name", "Email", "Attempt", "Score", "Status"],
    ...rows.map((a) => [
      a.student.name,
      a.student.email,
      a.attemptNo,
      a.score,
      a.status,
    ]),
  ]);
};
/** Compute best completed quiz score per learner in one aggregation. */
exports.book = async (req, res) => {
  const course = objectId(req.params.id),
    all = req.filters.format === "csv";
  const ids = await Enrollment.distinct("student", {
    course,
    status: "active",
  });
  const people = User.find({ _id: { $in: ids }, name: search(req.filters.q) })
    .select("name email")
    .sort("name _id")
    .lean();
  if (!all)
    people
      .skip((req.filters.page - 1) * req.filters.limit)
      .limit(req.filters.limit);
  const students = await people,
    student = { $in: students.map((u) => u._id) };
  const [tasks, quizzes, subs] = await Promise.all([
    Assignment.find({ course }).select("title").lean(),
    Quiz.find({ course }).select("title").lean(),
    Submission.find({ course, student })
      .select("student assignment marks")
      .lean(),
  ]);
  const best = await Attempt.aggregate([
    {
      $match: {
        quiz: { $in: quizzes.map((q) => q._id) },
        student,
        status: { $ne: "in_progress" },
      },
    },
    {
      $group: {
        _id: { student: "$student", quiz: "$quiz" },
        score: { $max: "$score" },
      },
    },
  ]);
  const scores = new Map(
    subs.map((s) => [s.student + "-" + s.assignment, s.marks]),
  );
  for (const a of best) scores.set(a._id.student + "-" + a._id.quiz, a.score);
  const columns = [...tasks, ...quizzes];
  const rows = [
    ["Name", "Email", ...columns.map((c) => c.title)],
    ...students.map((u) => [
      u.name,
      u.email,
      ...columns.map((c) => scores.get(u._id + "-" + c._id)),
    ]),
  ];
  return all ? csv(res, rows) : rows;
};
