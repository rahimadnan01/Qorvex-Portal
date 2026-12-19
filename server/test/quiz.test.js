const s = require("./setup"),
  engine = require("../src/services/attempt"),
  { Attempt } = require("../src/models");
test("all-or-nothing, negative and unanswered marks", () => {
  const q = {
    _id: "q",
    correctOptionIds: ["a", "b"],
    marks: 4,
    negativeMarks: 1,
  };
  const score = (ids) =>
    engine.grade([q], [{ question: "q", selectedOptionIds: ids }])[0]
      .marksAwarded;
  expect(score(["a"])).toBe(-1);
  expect(score(["b", "a"])).toBe(4);
  expect(score([])).toBe(0);
});
test("20 minute quiz resumes, protects keys, saves and auto-grades", async () => {
  const {
    api,
    admin,
    student: { accessToken: t },
    other: { accessToken: b },
  } = s;
  const course = (
    await api("post", "/courses", admin)
      .send({ title: "Test", enrollmentMode: "open" })
      .expect(200)
  ).body.data;
  const url = "/courses/" + course._id;
  await api("post", url + "/enroll", t).expect(200);
  const q = (
    await api("post", url + "/quizzes", admin)
      .send({
        title: "Web",
        durationMinutes: 20,
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 3600000),
        shuffleOptions: true,
        showResultsMode: "manual",
      })
      .expect(200)
  ).body.data;
  const quiz = "/quizzes/" + q._id;
  await api("post", quiz + "/questions/import", admin)
    .send({ csv: "type,text,options,correct,marks\nsingle,Pick A,A|B,0,5" })
    .expect(200);
  await api("patch", quiz, admin).send({ isPublished: true }).expect(200);
  const start = async () =>
    (await api("post", quiz + "/attempts", t).expect(200)).body.data;
  const [a, next] = await Promise.all([start(), start()]);
  expect(next._id).toBe(a._id);
  expect(next.questions).toEqual(a.questions);
  expect(next.expiresAt).toEqual(a.expiresAt);
  expect(+new Date(a.expiresAt) - new Date(a.startedAt)).toBe(1200000);
  expect(JSON.stringify(a)).not.toContain("correctOptionIds");
  const path = "/attempts/" + a._id;
  await Promise.all([
    api("get", path, b).expect(403),
    api("get", path, t).expect(200),
    api("post", quiz + "/attempts", b).expect(403),
  ]);
  const answers = [
    {
      question: a.questions[0]._id,
      selectedOptionIds: [
        a.questions[0].options.find((o) => o.text === "A")._id,
      ],
    },
  ];
  await api("patch", path + "/answers", t)
    .send({ answers })
    .expect(200);
  expect((await start()).answers[0].selectedOptionIds).toEqual(
    answers[0].selectedOptionIds,
  );
  // Re-check live enrollment even if another student is reading the same quiz.
  const enrollment = { course: course._id, student: s.student.user._id };
  const { Enrollment } = require("../src/models");
  await Enrollment.updateOne(enrollment, { status: "removed" });
  await api("patch", path + "/answers", t)
    .send({ answers })
    .expect(403);
  await api("post", path + "/submit", t).expect(403);
  await Enrollment.updateOne(enrollment, { status: "active" });
  await Attempt.updateOne(
    { _id: a._id },
    { expiresAt: new Date(Date.now() - 6000) },
  );
  await api("patch", path + "/answers", t)
    .send({ answers })
    .expect(409);
  expect(
    (await api("get", path + "/result", t)).body.data.score,
  ).toBeUndefined();
  await api("patch", quiz, admin).send({ released: true }).expect(200);
  expect((await api("get", path + "/result", t)).body.data).toMatchObject({
    score: 5,
    status: "auto_submitted",
  });
  await api("post", quiz + "/attempts", t).expect(403);
});
