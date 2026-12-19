const { Types } = require("mongoose");
const { Attempt, Enrollment, Course, Quiz } = require("../models");
const { questions } = require("./quiz");
const batch = require("../utils/batch");
const { check } = require("../utils/api");
const oid = (id) => new Types.ObjectId(id);

// Resolve membership using the stored course, never a caller-provided course ID.
// Keep each student's answers separate and discard the batch after delivery.
const joinCourse = (field) => [
  {
    $lookup: {
      from: Course.collection.name,
      localField: field,
      foreignField: "_id",
      as: "parent",
      pipeline: [{ $project: { status: 1 } }],
    },
  },
  { $unwind: "$parent" },
];
const startBatch = batch(
  async (inputs) => {
    const quiz = oid(inputs[0].quiz),
      students = inputs.map((i) => i.student);
    const [[q], previous, rows] = await Promise.all([
      Quiz.aggregate([
        { $match: { _id: quiz, isPublished: true } },
        ...joinCourse("course"),
        {
          $lookup: {
            from: Enrollment.collection.name,
            localField: "course",
            foreignField: "course",
            as: "members",
            pipeline: [
              { $match: { student: { $in: students }, status: "active" } },
              { $project: { student: 1 } },
            ],
          },
        },
      ]),
      Attempt.aggregate([
        { $match: { quiz, student: { $in: students } } },
        { $sort: { student: 1, attemptNo: -1 } },
        { $group: { _id: "$student", last: { $first: "$$ROOT" } } },
      ]),
      questions(quiz),
    ]);
    const members = new Set(q?.members.map((r) => String(r.student)));
    const attempts = new Map(previous.map((r) => [String(r._id), r.last]));
    return inputs.map(({ student }) => ({
      q,
      rows,
      allowed: members.has(String(student)),
      last: attempts.get(String(student)),
    }));
  },
  (input) => input.quiz,
);
exports.start = async (req) => {
  const data = await startBatch({ quiz: req.params.id, student: req.user._id });
  check(data.q, 404, "Record not found");
  check(data.allowed && data.q.parent.status === "active");
  return data;
};
const attempts = batch(async (ids) => {
  const rows = await Attempt.aggregate([
    { $match: { _id: { $in: ids.map(oid) } } },
    {
      $lookup: {
        from: Quiz.collection.name,
        localField: "quiz",
        foreignField: "_id",
        as: "metadata",
      },
    },
    { $unwind: "$metadata" },
    ...joinCourse("metadata.course"),
    {
      $lookup: {
        from: Enrollment.collection.name,
        localField: "student",
        foreignField: "student",
        as: "access",
        let: { courseId: "$metadata.course" },
        pipeline: [
          {
            $match: {
              status: "active",
              $expr: { $eq: ["$course", "$$courseId"] },
            },
          },
          { $project: { _id: 1 } },
          { $limit: 1 },
        ],
      },
    },
  ]);
  const map = new Map(rows.map((row) => [String(row._id), row]));
  return ids.map((id) => map.get(id.toLowerCase()));
});
exports.attempt = async (req) => {
  const doc = await attempts(req.params.id);
  check(doc, 404, "Record not found");
  const { metadata: q, parent, access, ...a } = doc;
  if (!req.admin) {
    check(String(a.student) === String(req.user._id));
    check(q.isPublished, 404, "Record not found");
    check(parent.status === "active" && access.length === 1);
  }
  // Manual marking can mutate an answer while another reader uses the same record.
  if (req.admin) a.answers = a.answers.map((answer) => ({ ...answer }));
  return { a, q };
};
exports.gradingRows = batch(async (ids) => {
  const rows = await questions(ids[0]);
  return ids.map(() => rows);
}, String);
