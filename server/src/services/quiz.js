const { Quiz, Question, Attempt } = require("../models"),
  { access } = require("./course"),
  { check, get, list } = require("../utils/api"),
  v = require("../validators/quiz");
const questions = (id) => Question.find({ quiz: id }).sort("order _id").lean();
async function read(req, id = req.params.id) {
  const q = await get(Quiz, id, req.admin ? {} : { isPublished: true });
  await access(req, q.course);
  return q;
}
async function editable(req, id) {
  const q = await read(req, id);
  check(
    !q.isPublished && !(await Attempt.exists({ quiz: id })),
    409,
    "Only unused draft quizzes can be edited",
  );
  return q;
}
exports.read = read;
exports.questions = questions;
exports.index = async (req) => {
  const course = req.params.courseId;
  await access(req, course);
  return list(
    req,
    Quiz,
    req.admin ? { course } : { course, isPublished: true },
  );
};
exports.detail = async (req) => {
  const q = await read(req);
  if (req.admin) q.questions = await questions(q._id);
  else {
    const filter = { quiz: q._id, student: req.user._id };
    const stale = await Attempt.findOne({
      ...filter,
      status: "in_progress",
      expiresAt: { $lt: new Date(Date.now() - 5000) },
    }).lean();
    if (stale) await require("./attempt").finalizeExpired(stale);
    q.attempts = await Attempt.find(filter)
      .select("status attemptNo expiresAt")
      .sort("-attemptNo")
      .lean();
  }
  return q;
};
exports.create = async (req) => {
  await access(req, req.params.courseId);
  check(
    req.body.endAt > req.body.startAt && !req.body.isPublished,
    422,
    "Create a draft with a valid time window",
  );
  return Quiz.create({
    ...req.body,
    course: req.params.courseId,
    createdBy: req.user._id,
  });
};
exports.update = async (req) => {
  const old = await read(req),
    q = { ...old, ...req.body };
  check(
    q.endAt > q.startAt && (!q.isPublished || q.totalMarks > 0),
    422,
    "Check dates and add a question before publishing",
  );
  if (await Attempt.exists({ quiz: q._id }))
    check(
      Object.keys(req.body).every((k) =>
        [
          "isPublished",
          "released",
          "showResultsMode",
          "showCorrectAnswers",
        ].includes(k),
      ),
      409,
      "Quiz already attempted",
    );
  return Quiz.findByIdAndUpdate(q._id, req.body, { new: true });
};
exports.remove = async (req) => {
  const q = await read(req);
  await Quiz.deleteOne({ _id: q._id });
  await Question.deleteMany({ quiz: q._id });
  await Attempt.deleteMany({ quiz: q._id });
};
function format(data) {
  const options = data.options.map((o) => ({
    _id: o._id || new (require("mongoose").Types.ObjectId)(),
    text: o.text || o,
  }));
  const ids =
    data.correct?.map((i) => options[i]?._id) || data.correctOptionIds || [];
  const short = data.type === "short";
  check(
    new Set(options.map((o) => String(o._id))).size === options.length &&
      new Set(ids.map(String)).size === ids.length &&
      ids.every((id) => options.some((o) => String(o._id) === String(id))),
    422,
    "Invalid correct choices",
  );
  check(
    short
      ? options.length === 0 && !ids.length
      : options.length >= 2 &&
          (data.type === "multiple" ? ids.length > 0 : ids.length === 1) &&
          (data.type !== "truefalse" || options.length === 2),
    422,
    "Check question options and correct answers",
  );
  return { ...data, options, correctOptionIds: ids };
}
async function total(quiz) {
  const rows = await questions(quiz);
  await Quiz.updateOne(
    { _id: quiz },
    { totalMarks: rows.reduce((s, q) => s + q.marks, 0) },
  );
}
exports.add = async (req) => {
  const q = await editable(req, req.params.id),
    rows = await questions(q._id);
  let data = req.path.endsWith("/import") ? req.body.questions : [req.body];
  if (req.body.csv) {
    try {
      data = require("csv-parse/sync")
        .parse(req.body.csv, {
          columns: true,
          skip_empty_lines: true,
          trim: true,
        })
        .map((r) =>
          v.question.parse({
            ...r,
            options: r.options ? r.options.split("|") : [],
            correct: r.correct ? r.correct.split("|").map(Number) : [],
            marks: Number(r.marks || 1),
            negativeMarks: Number(r.negativeMarks || 0),
          }),
        );
    } catch {
      check(false, 422, "Check CSV headers, options and marks");
    }
  }
  check(
    data?.length && rows.length + data.length <= 200,
    422,
    "Use 1–200 questions",
  );
  const result = await Question.insertMany(
    data.map((row, i) => ({
      ...format(row),
      quiz: q._id,
      order: (rows.at(-1)?.order ?? -1) + 1 + i,
    })),
  );
  await total(q._id);
  return result;
};
exports.edit = async (req) => {
  const old = await get(Question, req.params.id);
  await editable(req, old.quiz);
  if (req.method === "DELETE") await Question.deleteOne({ _id: old._id });
  else await Question.updateOne({ _id: old._id }, format(req.body));
  await total(old.quiz);
};
exports.reorder = async (req) => {
  const q = await editable(req, req.params.id),
    rows = await questions(q._id),
    { order } = req.body;
  check(
    order.length &&
      order.length === rows.length &&
      rows.every((row) => order.includes(String(row._id))),
    422,
    "Invalid question order",
  );
  await Question.bulkWrite(
    order.map((_id, i) => ({
      updateOne: { filter: { _id, quiz: q._id }, update: { order: i } },
    })),
  );
};
