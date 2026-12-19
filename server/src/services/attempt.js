const { Attempt } = require("../models"),
  { questions } = require("./quiz"),
  reads = require("./quizReads"),
  { check, get } = require("../utils/api");
const same = (a, b) => String(a) === String(b),
  inProgress = "in_progress";
function shuffle(rows, on) {
  if (on)
    for (let i = rows.length - 1; i > 0; i--) {
      const j = require("crypto").randomInt(i + 1);
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
  return rows;
}
function grade(rows, answers) {
  const map = new Map(answers.map((a) => [String(a.question), a]));
  return rows.map((q) => {
    const answer = map.get(String(q._id)) || {
      question: q._id,
      selectedOptionIds: [],
    };
    if (q.type === "short") return answer;
    const ids = answer.selectedOptionIds.map(String);
    const correct =
      ids.length === q.correctOptionIds.length &&
      q.correctOptionIds.every((id) => ids.includes(String(id)));
    return {
      ...answer,
      marksAwarded: !ids.length ? 0 : correct ? q.marks : -q.negativeMarks,
    };
  });
}
const sum = (answers) => answers.reduce((s, a) => s + (a.marksAwarded || 0), 0);
exports.grade = grade;
/** Compare and swap on revision so a concurrent autosave cannot be lost during grading. */
async function finish(a, auto = false) {
  while (a?.status === inProgress) {
    const answers = grade(await reads.gradingRows(a.quiz), a.answers);
    const done = await Attempt.findOneAndUpdate(
      { _id: a._id, status: inProgress, revision: a.revision },
      {
        answers,
        score: sum(answers),
        status: auto ? "auto_submitted" : "submitted",
        submittedAt: auto ? a.expiresAt : new Date(),
      },
      { new: true },
    ).lean();
    if (done) return done;
    a = await get(Attempt, a._id);
  }
  return a;
}
exports.finalizeExpired = (a) => finish(a, true);
exports.expire = async () => {
  for await (const a of Attempt.find({
    status: inProgress,
    expiresAt: { $lt: new Date(Date.now() - 5000) },
  }).lean())
    await finish(a, true);
};
const expired = (a) => Date.now() > +a.expiresAt + 5000;
const summary = ({ _id, status, expiresAt, attemptNo, startedAt }) => ({
  _id,
  status,
  expiresAt,
  startedAt,
  attemptNo,
  serverNow: new Date(),
});
async function render(a, reveal = false, rows) {
  const map = new Map(
    (rows || (await questions(a.quiz))).map((q) => [String(q._id), q]),
  );
  return {
    ...summary(a),
    answers: a.answers,
    questions: a.questionOrder.map((id, i) => {
      const {
        _id,
        type,
        text,
        marks,
        negativeMarks,
        options,
        explanation,
        correctOptionIds,
      } = map.get(String(id));
      return {
        _id,
        type,
        text,
        marks,
        negativeMarks,
        options: a.optionOrder[i].map((k) =>
          options.find((o) => same(o._id, k)),
        ),
        ...(reveal && { explanation, correctOptionIds }),
      };
    }),
  };
}
exports.start = async (req) => {
  const dataSet = await reads.start(req);
  const { q } = dataSet,
    filter = { quiz: q._id, student: req.user._id };
  let last = dataSet.last;
  if (last?.status === inProgress) {
    if (!expired(last)) return render(last, false, dataSet.rows);
    last = await finish(last, true);
  }
  const now = new Date();
  check(now >= q.startAt && now < q.endAt, 403, "Quiz is closed");
  const attemptNo = (last?.attemptNo || 0) + 1;
  check(attemptNo <= q.maxAttempts, 403, "No attempts left");
  const rows = shuffle([...dataSet.rows], q.shuffleQuestions);
  check(rows.length, 409, "Empty quiz");
  const data = {
    ...filter,
    attemptNo,
    startedAt: now,
    expiresAt: new Date(Math.min(+now + q.durationMinutes * 60000, +q.endAt)),
    questionOrder: rows.map((r) => r._id),
    questionTypes: rows.map((r) => r.type),
    optionOrder: rows.map((r) =>
      shuffle(
        r.options.map((o) => o._id),
        q.shuffleOptions,
      ),
    ),
  };
  try {
    return render((await Attempt.create(data)).toObject(), false, rows);
  } catch (e) {
    if (e.code !== 11000) throw e;
    const current = await Attempt.findOne({ ...filter, attemptNo }).lean();
    check(current?.status === inProgress, 409);
    return render(current);
  }
};
async function load(req) {
  let { a, q } = await reads.attempt(req);
  if (a.status === inProgress && expired(a)) a = await finish(a, true);
  return { a, q };
}
exports.fetch = async (req) => {
  const { a } = await load(req);
  return a.status === inProgress ? render(a) : summary(a);
};
exports.save = async (req) => {
  const { a } = await load(req);
  check(a.status === inProgress, 409, "Attempt is closed");
  const rows = new Map(
    a.questionOrder.map((id, i) => [
      String(id),
      { type: a.questionTypes[i], options: a.optionOrder[i] },
    ]),
  );
  const answers = new Map(a.answers.map((r) => [String(r.question), r]));
  for (const r of req.body.answers) {
    const q = rows.get(r.question),
      ids = r.selectedOptionIds;
    check(
      q &&
        new Set(ids).size === ids.length &&
        ids.every((id) => q.options.some((o) => same(o, id))) &&
        (q.type === "multiple" || ids.length <= 1) &&
        (q.type !== "short" || !ids.length),
      422,
      "Invalid answer",
    );
    answers.set(r.question, r);
  }
  const result = await Attempt.updateOne(
    {
      _id: a._id,
      status: inProgress,
      revision: a.revision,
      expiresAt: { $gte: new Date(Date.now() - 5000) },
    },
    { $set: { answers: [...answers.values()] }, $inc: { revision: 1 } },
  );
  check(result.modifiedCount, 409, "Attempt changed or expired");
};
exports.submit = async (req) => {
  const { a } = await load(req);
  return summary(await finish(a, Date.now() >= +a.expiresAt));
};
exports.canSee = (q) =>
  q.showResultsMode === "immediate" ||
  (q.showResultsMode === "manual" ? q.released : Date.now() >= +q.endAt);
exports.result = async (req) => {
  const { a, q } = await load(req);
  if (a.status === inProgress || !exports.canSee(q))
    return { ...summary(a), pending: true };
  return {
    ...(await render(a, q.showCorrectAnswers)),
    score: a.score,
    totalMarks: q.totalMarks,
    passMarks: q.passMarks,
    manualPending: a.answers.some((r) => r.marksAwarded == null),
  };
};
exports.manual = async (req) => {
  const { a } = await load(req),
    { marks, question } = req.body;
  const q = (await questions(a.quiz)).find((r) => same(r._id, question));
  check(
    a.status !== inProgress && q?.type === "short" && marks <= q.marks,
    422,
    "Invalid grade",
  );
  a.answers.find((r) => same(r.question, question)).marksAwarded = marks;
  check(
    (
      await Attempt.updateOne(
        { _id: a._id, revision: a.revision },
        {
          $set: { answers: a.answers, score: sum(a.answers) },
          $inc: { revision: 1 },
        },
      )
    ).modifiedCount,
    409,
  );
};
