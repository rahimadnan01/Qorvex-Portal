const { Assignment, Submission, Enrollment, User } = require("../models"),
  { access } = require("./course"),
  file = require("./file");
const { get, check, list, search } = require("../utils/api");
const visible = () => ({
  isPublished: true,
  $or: [{ publishAt: null }, { publishAt: { $lte: new Date() } }],
});
exports.visible = visible;
function historyFiles(s) {
  return [...s.files, ...s.history.flatMap((h) => h.files)];
}
exports.collection = (model) => {
  const task = model === Assignment,
    key = task ? "attachments" : "files";
  async function read(req, id = req.params.id) {
    const doc = await get(
      model,
      id,
      req.admin ? {} : task ? visible() : { isPublished: true },
    );
    await access(req, doc.course);
    return doc;
  }
  return {
    read,
    async index(req) {
      const course = req.params.courseId;
      await access(req, course);
      const filter = { course };
      if (!req.admin) filter.$and = [task ? visible() : { isPublished: true }];
      if (!task && req.filters.topic) filter.topic = search(req.filters.topic);
      const rows = await list(
        req,
        model,
        filter,
        task ? ["title"] : ["classTitle", "topic"],
      );
      if (task && !req.admin) {
        const subs = await Submission.find({
          student: req.user._id,
          assignment: { $in: rows.map((r) => r._id) },
        })
          .select("assignment status marks isLate")
          .lean();
        const byId = new Map(subs.map((s) => [String(s.assignment), s]));
        for (const row of rows) row.submission = byId.get(String(row._id));
      }
      return rows;
    },
    async create(req) {
      const c = await access(req, req.params.courseId);
      return file.save(
        req,
        c.slug + "/" + (task ? "attachments" : "resources"),
        {},
        (files) =>
          model.create({
            ...req.body,
            course: c._id,
            createdBy: req.user._id,
            [key]: files,
          }),
      );
    },
    async edit(req) {
      const doc = await read(req),
        c = await access(req, doc.course);
      return file.save(
        req,
        c.slug + "/" + (task ? "attachments" : "resources"),
        {},
        (files) =>
          model.findByIdAndUpdate(
            doc._id,
            { $set: req.body, $push: { [key]: { $each: files } } },
            { new: true },
          ),
      );
    },
    async remove(req) {
      const doc = await read(req);
      if (task) {
        for await (const sub of Submission.find({ assignment: doc._id }).lean())
          await file.remove(historyFiles(sub));
        await Submission.deleteMany({ assignment: doc._id });
      }
      await file.remove(doc[key]);
      await model.deleteOne({ _id: doc._id });
    },
    async download(req) {
      return file.link((await read(req))[key], req.params.fileId);
    },
  };
};
const assignment = exports.collection(Assignment);
exports.mine = async (req) => {
  await assignment.read(req);
  return Submission.findOne({
    assignment: req.params.id,
    student: req.user._id,
  }).lean();
};
/** A version check prevents simultaneous resubmissions from overwriting history. */
exports.submit = async (req) => {
  const a = await assignment.read(req),
    c = await access(req, a.course),
    student = req.user._id;
  const filter = { assignment: a._id, student },
    old = await Submission.findOne(filter).select("-history").lean();
  const now = new Date(),
    isLate = now > a.dueAt;
  check(!isLate || a.allowLate, 403, "Deadline has passed");
  return file.save(
    req,
    c.slug + "/assignments/" + a._id + "/" + student,
    a,
    async (files) => {
      const update = {
        ...filter,
        course: a.course,
        files,
        note: req.body.note || "",
        isLate,
        submittedAt: now,
        status: "submitted",
      };
      if (!old) return Submission.create(update);
      const sub = await Submission.findOneAndUpdate(
        { ...filter, version: old.version },
        {
          $set: update,
          $inc: { version: 1 },
          $unset: { feedback: 1, marks: 1, reviewedAt: 1, reviewedBy: 1 },
          $push: {
            history: {
              files: old.files,
              version: old.version,
              submittedAt: old.submittedAt,
              note: old.note,
            },
          },
        },
        { new: true },
      );
      check(sub, 409);
      return sub;
    },
    true,
  );
};
exports.review = async (req) => {
  const sub = await get(Submission, req.params.id),
    a = await get(Assignment, sub.assignment);
  const { version, ...data } = req.body;
  check(!(data.marks > a.maxMarks), 422, "Marks exceed maximum");
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, version: version ?? sub.version },
    { ...data, reviewedBy: req.user._id, reviewedAt: new Date() },
    { new: true },
  );
  check(updated, 409);
  return updated;
};
exports.download = async (req) => {
  const sub = await get(Submission, req.params.id);
  check(req.admin || String(sub.student) === String(req.user._id));
  await assignment.read(req, sub.assignment);
  return file.link(historyFiles(sub), req.params.fileId);
};
exports.submissions = async (req) => {
  const a = await assignment.read(req);
  const { status, q } = req.filters,
    filter = { assignment: a._id };
  const noQuery = { ...req, filters: { ...req.filters, q: "" } };
  if (status === "missing") {
    const ids = await Enrollment.distinct("student", {
      course: a.course,
      status: "active",
    });
    const done = await Submission.distinct("student", filter);
    return (
      await list(
        req,
        User,
        { _id: { $in: ids, $nin: done } },
        ["name", "email"],
        "name email",
      )
    ).map((student) => ({ student, status: "missing" }));
  }
  if (status === "late") filter.isLate = true;
  else if (status) filter.status = status;
  if (q)
    filter.student = { $in: await User.distinct("_id", { name: search(q) }) };
  return list(noQuery, Submission, filter).populate("student", "name email");
};
