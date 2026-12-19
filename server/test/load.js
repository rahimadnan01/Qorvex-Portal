const { Course, User, Enrollment, Quiz, Question } = require("../src/models");
module.exports = async (
  s,
  { wifi = false, loginOnly = false, distinct = false } = {},
) => {
  const assert = require("node:assert/strict");
  const passwords = Array.from(
    { length: distinct ? 50 : 1 },
    () => require("node:crypto").randomBytes(24).toString("hex") + "X9",
  );
  const digests = wifi
    ? await Promise.all(
        passwords.map((value) => require("bcrypt").hash(value, 12)),
      )
    : ["disabled"];
  const owner = s.student.user._id;
  const users = await User.insertMany(
    Array.from({ length: 500 }, (_, i) => ({
      name: "User " + i,
      email: i + "@school.example",
      passwordHash: i < 50 ? digests[i % digests.length] : "disabled",
    })),
  );
  const courses = await Course.insertMany(
    Array.from({ length: 10 }, (_, i) => ({
      title: "Web " + i,
      slug: "web-" + i,
      createdBy: owner,
    })),
  );
  await Enrollment.insertMany(
    users.map((u, i) => ({
      student: u.id,
      course: courses[Math.floor(i / 50)].id,
      status: "active",
    })),
  );
  const q = await Quiz.create({
    course: courses[0].id,
    title: "Concurrency",
    createdBy: owner,
    startAt: new Date(0),
    endAt: new Date(Date.now() + 3600000),
    durationMinutes: 20,
    isPublished: true,
    totalMarks: 10,
  });
  const id = new (require("mongoose").Types.ObjectId)();
  await Question.insertMany(
    Array.from({ length: 10 }, (_, order) => ({
      quiz: q.id,
      type: "single",
      text: "Question " + order,
      options: [{ _id: id, text: "A" }, { text: "B" }],
      correctOptionIds: [id],
      marks: 1,
      negativeMarks: 0,
      order,
    })),
  );
  let tokens = users
    .slice(0, 50)
    .map((u) =>
      require("jsonwebtoken").sign(
        { sub: u.id, tokenVersion: 0, role: "student" },
        process.env.JWT_ACCESS_SECRET,
      ),
    );
  const cookies = [],
    saves = [];
  let requests = 0,
    throttled = 0;
  async function run(name, fn) {
    const times = [];
    const results = await Promise.all(
      tokens.map(async (t, i) => {
        const begin = performance.now();
        const r = await fn(t, i);
        requests++;
        if (r.status === 429) throttled++;
        if (r.status !== 200) return { failure: r.status };
        if (name === "login")
          cookies[i] = r.headers["set-cookie"][0].split(";")[0];
        times.push(Math.round(performance.now() - begin));
        return r.body.data;
      }),
    );
    const errors = results.filter((r) => r?.failure);
    if (errors.length) {
      console.log(
        name,
        "errors",
        errors.length,
        "first status",
        errors[0].failure,
        "429s",
        throttled,
      );
      throw Error("Unexpected response");
    }
    times.sort((a, b) => a - b);
    if (name === "save") saves.push(...times);
    console.log(name, "p50/p95/max ms", times[24], times[47], times[49]);
    return results;
  }
  if (wifi) {
    console.log(
      "Login workers",
      process.env.UV_THREADPOOL_SIZE || "default",
      "distinct hashes",
      new Set(digests).size,
    );
    assert.equal(new Set(digests).size, distinct ? 50 : 1);
    assert(
      digests.every((digest) => require("bcrypt").getRounds(digest) === 12),
    );
    const timing = require("node:diagnostics_channel").channel(
      "portal.login.timing",
    );
    const samples = [];
    const record = (sample) => samples.push(sample);
    timing.subscribe(record);
    try {
      const logins = await run("login", (_, i) =>
        s
          .api("post", "/auth/login")
          .send({
            email: users[i].email,
            password: passwords[i % passwords.length],
          }),
      );
      assert.equal(samples.length, 50);
      assert.equal(new Set(cookies).size, 50);
      logins.forEach((session, i) =>
        assert.equal(session.user._id, users[i].id),
      );
    } finally {
      timing.unsubscribe(record);
    }
    for (const field of ["lookup", "verify", "session"]) {
      const values = samples
        .map((x) => Math.round(x[field]))
        .sort((a, b) => a - b);
      console.log(field, "p50/p95/max ms", values[24], values[47], values[49]);
    }
    if (loginOnly) return samples.length;
    const sessions = await run("refresh", (_, i) =>
      s.api("post", "/auth/refresh").set("Cookie", cookies[i]),
    );
    tokens = sessions.map((session, i) => {
      assert.equal(session.user._id, users[i].id);
      return session.accessToken;
    });
  }
  const attempts = await run("start", (t) =>
    s.api("post", "/quizzes/" + q.id + "/attempts", t),
  );
  assert.equal(new Set(attempts.map((a) => a._id)).size, 50);
  for (let n = wifi ? 1 : 10; n <= 10; n++)
    await run("save", (t, i) =>
      s.api("patch", "/attempts/" + attempts[i]._id + "/answers", t).send({
        answers: attempts[i].questions.slice(0, n).map((r) => ({
          question: r._id,
          selectedOptionIds: [id],
        })),
      }),
    );
  await run("submit", (t, i) =>
    s.api("post", "/attempts/" + attempts[i]._id + "/submit", t),
  );
  if (wifi) {
    saves.sort((a, b) => a - b);
    console.log("500 saves p50/p95/max ms", saves[249], saves[474], saves[499]);
    console.log("same IP responses", requests, "429s", throttled);
    assert.equal(requests, 700);
  }
  return require("../src/models").Attempt.countDocuments({
    quiz: q._id,
    score: 10,
    status: "submitted",
  });
};
