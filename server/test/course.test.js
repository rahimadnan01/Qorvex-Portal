const s = require("./setup");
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
} = require("../src/models");
const file = require("../src/services/file");

test("course code is private and enrollment gates access", async () => {
  const {
    admin,
    api,
    student: { accessToken: a },
    other: { accessToken: b },
  } = s;
  await api("post", "/courses", a).send({ title: "Test" }).expect(403);
  const { _id, enrollmentCode } = (
    await api("post", "/courses", admin).send({ title: "Test" }).expect(200)
  ).body.data;
  const url = "/courses/" + _id;
  expect(
    (await api("get", "/courses/available", a)).body.data[0].enrollmentCode,
  ).toBeUndefined();
  await api("post", url + "/enroll", a)
    .send({ code: "wrong" })
    .expect(403);
  await api("post", url + "/enroll", a)
    .send({ code: enrollmentCode })
    .expect(200);
  await api("get", url, a).expect(200);
  await api("get", url, b).expect(403);
  await api("patch", url, admin)
    .send({ status: "archived" })
    .expect(200);
  await api("get", url, a).expect(403);
  await api("patch", url, admin).send({ status: "active" }).expect(200);
  await api("delete", url, admin).expect(200);
  await api("get", url, a).expect(403);
  await api("patch", url, admin).send({ status: "active" }).expect(200);
  await api("delete", url + "/permanent", admin).expect(200);
  await api("get", url, admin).expect(404);
});

test("permanent course deletion removes child records and uploaded files", async () => {
  const { admin, api, student } = s;
  const { _id: courseId } = (
    await api("post", "/courses", admin)
      .send({ title: "Course to delete" })
      .expect(200)
  ).body.data;
  const teacher = await User.findOne({ role: "admin" }).select("_id").lean();
  const assignmentFile = {
      publicId: "test/course-delete/assignment",
      resourceType: "raw",
      originalName: "assignment.pdf",
    },
    currentFile = {
      publicId: "test/course-delete/submission-current",
      resourceType: "raw",
      originalName: "submission.pdf",
    },
    oldFile = {
      publicId: "test/course-delete/submission-history",
      resourceType: "raw",
      originalName: "old-submission.pdf",
    },
    resourceFile = {
      publicId: "test/course-delete/resource",
      resourceType: "raw",
      originalName: "notes.pdf",
    };
  const [assignment, quiz] = await Promise.all([
    Assignment.create({
      course: courseId,
      createdBy: teacher._id,
      title: "Assignment to delete",
      attachments: [assignmentFile],
    }),
    Quiz.create({
      course: courseId,
      createdBy: teacher._id,
      title: "Quiz to delete",
    }),
  ]);
  await Promise.all([
    Enrollment.create({ course: courseId, student: student.user._id }),
    Resource.create({
      course: courseId,
      createdBy: teacher._id,
      classTitle: "Resource to delete",
      files: [resourceFile],
    }),
    Submission.create({
      assignment: assignment._id,
      course: courseId,
      student: student.user._id,
      files: [currentFile],
      history: [{ files: [oldFile], version: 1 }],
    }),
    Question.create({ quiz: quiz._id, text: "Question to delete" }),
    Attempt.create({ quiz: quiz._id, student: student.user._id, attemptNo: 1 }),
  ]);

  await api(
    "delete",
    "/courses/" + courseId + "/permanent",
    student.accessToken,
  ).expect(403);
  const cleanup = jest
    .spyOn(file, "remove")
    .mockRejectedValueOnce(Error("temporary storage failure"))
    .mockResolvedValue();
  try {
    const url = "/courses/" + courseId;
    await api("delete", url + "/permanent", admin).expect(500);
    expect((await Course.findById(courseId).lean()).status).toBe("deleting");
    await api("get", url, admin).expect(409);
    expect(await Submission.countDocuments({ course: courseId })).toBe(1);

    await api("delete", url + "/permanent", admin).expect(200, {
      success: true,
      data: { deleted: true },
    });
    const courseIds = [courseId];
    const remaining = await Promise.all([
      Course.countDocuments({ _id: courseIds[0] }),
      Enrollment.countDocuments({ course: courseIds[0] }),
      Resource.countDocuments({ course: courseIds[0] }),
      Assignment.countDocuments({ course: courseIds[0] }),
      Submission.countDocuments({ course: courseIds[0] }),
      Quiz.countDocuments({ course: courseIds[0] }),
      Question.countDocuments({ quiz: quiz._id }),
      Attempt.countDocuments({ quiz: quiz._id }),
    ]);
    expect(remaining).toEqual(Array(8).fill(0));
    expect(cleanup).toHaveBeenCalledTimes(2);
    const publicIds = cleanup.mock.calls[1][0].map((entry) => entry.publicId);
    expect(publicIds).toEqual(
      expect.arrayContaining([
        assignmentFile.publicId,
        currentFile.publicId,
        oldFile.publicId,
        resourceFile.publicId,
      ]),
    );
  } finally {
    cleanup.mockRestore();
  }
});
