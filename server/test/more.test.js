const s = require("./setup");
const { Attempt } = require("../src/models");
const files = require("../src/services/file");
test("approval, draft and schedule gates, removal and account suspension", async () => {
  const {
    admin,
    api,
    student: { accessToken: t, user },
  } = s;
  const course = (
    await api("post", "/courses", admin)
      .send({ title: "Approval", enrollmentMode: "approval" })
      .expect(200)
  ).body.data;
  const path = "/courses/" + course._id;
  const e = (await api("post", path + "/enroll", t).expect(200)).body.data;
  expect(e.status).toBe("pending");
  await api("get", path + "/resources", t).expect(403);
  await api("patch", "/enrollments/" + e._id, admin)
    .send({ status: "active" })
    .expect(200);
  const a = (
    await api("post", path + "/assignments", admin)
      .send({ title: "Hidden", dueAt: new Date(Date.now() + 900000) })
      .expect(200)
  ).body.data;
  const url = "/assignments/" + a._id;
  await api("get", url, t).expect(404);
  await api("patch", url, admin)
    .send({ isPublished: true, publishAt: new Date(Date.now() + 600000) })
    .expect(200);
  await api("get", url, t).expect(404);
  expect(
    (await api("get", path + "/assignments?q=Hidden", t)).body.data,
  ).toHaveLength(0);
  await api("patch", url, admin).send({ publishAt: null }).expect(200);
  await api("get", url, t).expect(200);
  await api("patch", "/enrollments/" + e._id, admin)
    .send({ status: "removed" })
    .expect(200);
  await api("get", url, t).expect(403);
  await api("patch", "/admin/students/" + user._id, admin)
    .send({ isActive: false })
    .expect(200);
  await api("get", "/auth/me", t).expect(401);
});
test("failed second upload rolls back first asset and does not commit", async () => {
  const f = {
    originalname: "hello.txt",
    buffer: Buffer.from("test"),
    size: 4,
    mimetype: "text/plain",
  };
  const commit = jest.fn(),
    remove = jest.spyOn(files, "remove").mockResolvedValue();
  jest
    .spyOn(files, "put")
    .mockResolvedValueOnce({ publicId: "first" })
    .mockRejectedValueOnce(Error("Upload failed"));
  await expect(
    files.save({ files: { files: [f, f] } }, "demo", {}, commit),
  ).rejects.toThrow("Upload failed");
  expect(remove).toHaveBeenCalledWith([{ publicId: "first" }]);
  expect(commit).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});
test("manual grade after cron expiration and CSV", async () => {
  const {
    admin,
    api,
    other: { accessToken: t },
  } = s;
  const course = (
    await api("post", "/courses", admin).send({
      title: "Open",
      enrollmentMode: "open",
    })
  ).body.data;
  const path = "/courses/" + course._id;
  await api("post", path + "/enroll", t).expect(200);
  const q = (
    await api("post", path + "/quizzes", admin)
      .send({
        title: "Short",
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 60000),
        durationMinutes: 20,
      })
      .expect(200)
  ).body.data;
  const url = "/quizzes/" + q._id;
  const [r] = (
    await api("post", url + "/questions", admin)
      .send({ type: "short", text: "Explain", marks: 5 })
      .expect(200)
  ).body.data;
  await api("patch", url, admin).send({ isPublished: true }).expect(200);
  const a = (await api("post", url + "/attempts", t).expect(200)).body.data;
  expect(a.expiresAt).toBe(q.endAt);
  const attempt = "/attempts/" + a._id;
  await api("patch", attempt + "/answers", t)
    .send({ answers: [{ question: r._id, textAnswer: "Answer" }] })
    .expect(200);
  await Attempt.updateOne(
    { _id: a._id },
    { expiresAt: new Date(Date.now() - 8000) },
  );
  await require("../src/services/attempt").expire();
  expect(
    (await api("get", attempt + "/result", t)).body.data.manualPending,
  ).toBe(true);
  await api("patch", attempt + "/grade", admin)
    .send({ question: r._id, marks: 4 })
    .expect(200);
  expect((await api("get", attempt + "/result", t)).body.data.score).toBe(4);
  expect((await api("get", url + "/export", admin)).text).toContain('"4"');
  expect((await api("get", path + "/gradebook", admin)).body.data[1][2]).toBe(
    4,
  );
});
