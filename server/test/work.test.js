const s = require("./setup"),
  file = require("../src/services/file");
jest
  .spyOn(file, "put")
  .mockImplementation(async (f) => ({
    publicId: "test",
    originalName: f.originalname,
    size: f.size,
    resourceType: "raw",
  }));
jest.spyOn(file, "remove").mockResolvedValue(undefined);
jest
  .spyOn(file, "link")
  .mockReturnValue({ url: "https://example.invalid/signed" });
test("protected resources, file validation, resubmission and review", async () => {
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
  const pdf = Buffer.from("%PDF-1.4\n%test\n%%EOF");
  const zip = Buffer.from(
    require("fflate").zipSync(
      { "app.js": Buffer.alloc(6 * 1048576, 65) },
      { level: 0 },
    ),
  );
  const attach = (r) =>
    r.attach("files[]", pdf, "slides.pdf").attach("files[]", zip, "source.zip");
  const resource = (
    await attach(
      api("post", url + "/resources", admin)
        .field("classTitle", "Class 5")
        .field("topic", "React Hooks")
        .field("classDate", "2026-12-01")
        .field("isPublished", "true"),
    ).expect(200)
  ).body.data;
  const download =
    "/resources/" + resource._id + "/files/" + resource.files[0]._id + "/url";
  await api("get", download, b).expect(403);
  await api("get", download, t).expect(200);
  const a = (
    await api("post", url + "/assignments", admin)
      .send({
        title: "Web",
        isPublished: true,
        dueAt: new Date(Date.now() + 3600000),
      })
      .expect(200)
  ).body.data;
  const path = "/assignments/" + a._id + "/submission";
  await api("put", path, t)
    .attach("files", Buffer.from("wrong"), "bad.pdf")
    .expect(422);
  const sub = (await attach(api("put", path, t)).expect(200)).body.data;
  expect(sub.files).toHaveLength(2);
  await api("post", url + "/enroll", b).expect(200);
  const link =
    "/submissions/" + sub._id + "/files/" + sub.files[0]._id + "/url";
  await api("get", link, b).expect(403);
  await api("get", link, t).expect(200);
  await api(
    "get",
    "/submissions/" + sub._id + "/download/" + sub.files[1]._id,
    admin,
  ).expect(200);
  const next = (
    await api("put", path, t).attach("files", pdf, "new.pdf").expect(200)
  ).body.data;
  expect(next.history[0].files).toHaveLength(2);
  expect(next.version).toBe(2);
  await api("patch", "/submissions/" + sub._id + "/review", admin)
    .send({ marks: 90, feedback: "Nice", status: "reviewed" })
    .expect(200);
  expect((await api("get", path, t)).body.data.feedback).toBe("Nice");
  expect(
    (await api("get", url + "/gradebook?format=csv", admin).expect(200)).text,
  ).toContain('"90"');
  await api("get", "/me/dashboard", t).expect(200);
  await api("get", "/admin/overview", admin).expect(200);
  await api("patch", "/assignments/" + a._id, admin)
    .send({ dueAt: new Date(0), allowLate: false })
    .expect(200);
  await api("put", path, t).attach("files", pdf, "late.pdf").expect(403);
});
