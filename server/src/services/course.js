const {
    Course,
    Enrollment,
    User,
    Resource,
    Assignment,
    Submission,
    Quiz,
    Question,
    Attempt,
  } = require("../models"),
  { check, get, list, search } = require("../utils/api"),
  { randomBytes } = require("crypto"),
  file = require("./file");
const code = () => randomBytes(5).toString("hex").toUpperCase();
exports.create = (req) =>
  Course.create({
    ...req.body,
    slug:
      req.body.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + code(),
    createdBy: req.user._id,
    enrollmentCode: code(),
  });
exports.edit = async (req) => {
  const { regenerate, ...data } = req.body;
  if (regenerate) data.enrollmentCode = code();
  const course = await get(Course, req.params.id);
  check(course.status !== "deleting", 409, "Course deletion is in progress");
  const updated = await Course.findOneAndUpdate(
    { _id: course._id, status: { $ne: "deleting" } },
    data,
    { new: true },
  );
  check(updated, 409, "Course deletion is in progress");
  return updated;
};
exports.archive = async (req) => {
  const course = await get(Course, req.params.id);
  check(course.status !== "deleting", 409, "Course deletion is in progress");
  const updated = await Course.findOneAndUpdate(
    { _id: course._id, status: { $ne: "deleting" } },
    { status: "archived" },
    { new: true },
  );
  check(updated, 409, "Course deletion is in progress");
  return updated;
};
exports.remove = async (req) => {
  const course = await get(Course, req.params.id),
    courseId = course._id;

  // Lock the course so new enrollments and course content cannot be created
  // while its dependent records and uploaded assets are being removed.
  if (course.status !== "deleting")
    await Course.updateOne({ _id: courseId }, { status: "deleting" });

  const [resources, assignments, submissions, quizzes] = await Promise.all([
    Resource.find({ course: courseId }).select("files").lean(),
    Assignment.find({ course: courseId }).select("attachments").lean(),
    Submission.find({ course: courseId }).select("files history.files").lean(),
    Quiz.find({ course: courseId }).select("_id").lean(),
  ]);
  const assets = [
    ...resources.flatMap((item) => item.files || []),
    ...assignments.flatMap((item) => item.attachments || []),
    ...submissions.flatMap((item) => [
      ...(item.files || []),
      ...(item.history || []).flatMap((version) => version.files || []),
    ]),
  ].filter((item) => item.publicId);
  await file.remove(assets);

  const quizIds = quizzes.map((quiz) => quiz._id);
  // Keep quizzes until attempts and questions are gone so a retry can find
  // their IDs if any database deletion below fails partway through.
  await Attempt.deleteMany({ quiz: { $in: quizIds } });
  await Question.deleteMany({ quiz: { $in: quizIds } });
  await Submission.deleteMany({ course: courseId });
  await Resource.deleteMany({ course: courseId });
  await Assignment.deleteMany({ course: courseId });
  await Enrollment.deleteMany({ course: courseId });
  await Quiz.deleteMany({ course: courseId });

  const result = await Course.deleteOne({ _id: courseId });
  check(result.deletedCount, 404, "Course not found");
  return { deleted: true };
};
exports.ids = async (student) => {
  const ids = await Enrollment.distinct("course", {
    student,
    status: "active",
  });
  return Course.distinct("_id", { _id: { $in: ids }, status: "active" });
};
/** Authorize against the parent stored in MongoDB, including for nested files. */
exports.access = async (req, id) => {
  const [course, active] = await Promise.all([
    get(Course, id),
    req.admin ||
      Enrollment.exists({
        student: req.user._id,
        course: id,
        status: "active",
      }),
  ]);
  check(course.status !== "deleting", 409, "Course deletion is in progress");
  if (!req.admin) {
    check(course.status === "active" && active);
    delete course.enrollmentCode;
  }
  return course;
};
exports.list = async (req) => {
  if (req.admin) return list(req, Course, {});
  const rows = await Enrollment.find({
    student: req.user._id,
    status: { $ne: "removed" },
  }).lean();
  const active = rows.filter((e) => e.status === "active").map((e) => e.course);
  const courses = await list(
    req,
    Course,
    {
      status: "active",
      _id: req.path.endsWith("mine") ? { $in: active } : { $nin: active },
    },
    ["title"],
    "-enrollmentCode",
  );
  const pending = new Set(rows.map((e) => String(e.course)));
  return courses.map((c) => ({
    ...c,
    pending: pending.has(String(c._id)) && !req.path.endsWith("mine"),
  }));
};
exports.enroll = async (req) => {
  const course = await get(Course, req.params.id, { status: "active" });
  const student = req.admin
    ? await User.findOne({
        email: req.body.email,
        role: "student",
        isActive: true,
      })
    : req.user;
  check(student, 404, "Student not found");
  if (!req.admin && course.enrollmentMode === "code")
    check(
      req.body.code === course.enrollmentCode,
      403,
      "Incorrect course code",
    );
  const status =
    req.admin || course.enrollmentMode !== "approval" ? "active" : "pending";
  const filter = { course: course._id, student: student._id };
  if (!req.admin) filter.status = { $ne: "active" };
  return Enrollment.findOneAndUpdate(
    filter,
    { $set: { status } },
    { upsert: true, new: true },
  );
};
exports.students = async (req) => {
  const filter = { course: req.params.id, status: { $ne: "removed" } };
  if (req.filters.q)
    filter.student = {
      $in: await User.distinct("_id", { name: search(req.filters.q) }),
    };
  return list(
    { ...req, filters: { ...req.filters, q: "" } },
    Enrollment,
    filter,
  ).populate("student", "name email");
};
exports.status = async (req) => {
  const enrollment = await get(Enrollment, req.params.id),
    course = await get(Course, enrollment.course);
  check(course.status !== "deleting", 409, "Course deletion is in progress");
  return Enrollment.findByIdAndUpdate(req.params.id, req.body, { new: true });
};
