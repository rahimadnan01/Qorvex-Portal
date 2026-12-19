const s = require("./setup");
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
  await api("delete", url, admin).expect(200);
  await api("get", url, a).expect(403);
});
