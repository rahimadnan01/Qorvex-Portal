// Explicit live test. Only generated collections and test-owned uploads are cleaned up.
const env = require("../src/config/env"),
  m = require("mongoose"),
  crypto = require("node:crypto"),
  request = require("supertest"),
  assert = require("node:assert/strict");
assert(env.NODE_ENV === "development" && env.MONGODB_URI && env.CLOUDINARY_URL);
const prefix = "verify_" + crypto.randomBytes(8).toString("hex") + "_";
m.pluralize((name) => prefix + name.toLowerCase());
Object.assign(env, {
  NODE_ENV: "test",
  JWT_ACCESS_SECRET: crypto.randomBytes(40).toString("hex"),
  ADMIN_NAME: "Test Admin",
  ADMIN_EMAIL: "admin@test.example",
  ADMIN_PASSWORD: "a8" + crypto.randomBytes(20).toString("hex"),
  SMTP_HOST: "",
});
const app = require("../src/app"),
  file = require("../src/services/file"),
  cloud = require("cloudinary").v2;
const assets = [],
  put = file.put;
file.put = async (...args) => {
  const f = await put(...args);
  assets.push(f);
  return f;
};
let server,
  stage = "connection";
const api = (method, path, token) =>
  request(server)
    [method]("/api/v1" + path)
    .set("Authorization", "Bearer " + (token || ""));
async function perform(label, fn) {
  stage = label;
  try {
    await fn();
    console.log("PASS", label);
  } catch (e) {
    process.exitCode = 1;
    console.error(
      "FAIL",
      label,
      stage,
      e.name,
      e.code,
      e.status,
      e.http_code,
      /expected \d+/.test(e.message)
        ? e.message.match(/expected \d+.*?got \d+/)?.[0]
        : "",
    );
  }
}
async function test() {
  console.log("Test prefix", prefix);
  await require("../src/config/db")(env.MONGODB_URI);
  const models = Object.values(m.models);
  assert(
    models.length > 0 &&
      models.every((model) => model.collection.name.startsWith(prefix)),
  );
  await require("../src/scripts/seedAdmin")();
  server = app.listen(0, "127.0.0.1");
  const credentials = { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD };
  const admin = (await api("post", "/auth/login").send(credentials).expect(200))
    .body.data;
  const token = admin.accessToken;
  console.log("PASS Atlas indexes, seed and login");
  const register = async (email) =>
    (
      await api("post", "/auth/register")
        .send({ name: "Live Student", email, password: env.ADMIN_PASSWORD })
        .expect(201)
    ).body.data.accessToken;
  const t = await register("one@test.example"),
    b = await register("two@test.example");
  const course = (
    await api("post", "/courses", token)
      .send({ title: "Live Check" })
      .expect(200)
  ).body.data;
  const path = "/courses/" + course._id;
  await api("post", path + "/enroll", t)
    .send({ code: course.enrollmentCode })
    .expect(200);
  await api("get", path, b).expect(403);
  console.log("PASS registration and course access");
  let validLink, expiry;
  if (!process.argv.includes("--load-only"))
    await perform("Cloudinary file flow", async () => {
      stage = "private upload";
      const pdf = Buffer.from(
        "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF",
      );
      const zip = Buffer.from(
        require("fflate").zipSync(
          { "notes.txt": Buffer.alloc(6 * 1048576, 65) },
          { level: 0 },
        ),
      );
      const resource = (
        await api("post", path + "/resources", token)
          .field("classTitle", "Class 5")
          .field("topic", "React Hooks")
          .field("classDate", "2026-12-01")
          .field("isPublished", "true")
          .attach("files", pdf, "slides.pdf")
          .expect(200)
      ).body.data;
      const resourcePath = "/resources/" + resource._id;
      const link = resourcePath + "/files/" + resource.files[0]._id + "/url";
      await api("get", link, b).expect(403);
      validLink = (await api("get", link, t).expect(200)).body.data.url;
      expiry = Number(new URL(validLink).searchParams.get("expires_at")) * 1000;
      assert(expiry > Date.now() && expiry <= Date.now() + 121000);
      async function verify(url, expected) {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(60000),
        });
        console.log(stage, response.status);
        assert.equal(response.status, 200);
        assert(Buffer.from(await response.arrayBuffer()).equals(expected));
      }
      stage = "resource download";
      await verify(validLink, pdf);
      const a = (
        await api("post", path + "/assignments", token)
          .send({
            title: "Test",
            isPublished: true,
            dueAt: new Date(Date.now() + 3600000),
          })
          .expect(200)
      ).body.data;
      const task = "/assignments/" + a._id,
        submit = task + "/submission";
      stage = "6 MB ZIP and PDF upload";
      const sub = (
        await api("put", submit, t)
          .attach("files", pdf, "test.pdf")
          .attach("files", zip, "project.zip")
          .expect(200)
      ).body.data;
      assert.equal(sub.files.length, 2);
      await api("post", path + "/enroll", b)
        .send({ code: course.enrollmentCode })
        .expect(200);
      const review = "/submissions/" + sub._id;
      await api(
        "get",
        review + "/files/" + sub.files[0]._id + "/url",
        b,
      ).expect(403);
      for (const f of sub.files) {
        stage = "admin download " + f.originalName;
        await verify(
          (await api("get", review + "/download/" + f._id, token).expect(200))
            .body.data.url,
          f.originalName.endsWith("zip") ? zip : pdf,
        );
      }
      stage = "history and grading";
      const next = (
        await api("put", submit, t).attach("files", pdf, "rev2.pdf").expect(200)
      ).body.data;
      assert.equal(next.history[0].files.length, 2);
      await api("patch", review + "/review", token)
        .send({ marks: 90, feedback: "Good", status: "reviewed" })
        .expect(200);
      assert.equal(
        (await api("get", submit, t).expect(200)).body.data.feedback,
        "Good",
      );
      assert(
        (
          await api("get", path + "/gradebook?format=csv", token).expect(200)
        ).text.includes('"90"'),
      );
      await api("delete", task, token).expect(200);
      console.log(
        "PASS private files, ownership, resubmission, review, CSV and assignment removal",
      );
    });
  if (!process.argv.includes("--files-only"))
    await perform(
      process.argv.includes("--login-only")
        ? "50 Atlas logins"
        : "50 concurrent Atlas quiz scores",
      async () => {
        assert.equal(
          await require("./load")(
            { api, student: admin },
            {
              wifi:
                process.argv.includes("--wifi") ||
                process.argv.includes("--login-only"),
              loginOnly: process.argv.includes("--login-only"),
              distinct: process.argv.includes("--distinct"),
            },
          ),
          50,
        );
      },
    );
  if (validLink && expiry > Date.now() - 300000 && expiry < Date.now() + 121000)
    await perform("expired download rejected", async () => {
      await new Promise((r) =>
        setTimeout(r, Math.max(0, expiry - Date.now() + 4000)),
      );
      const response = await fetch(validLink, {
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
      console.log("Expired status", response.status);
      assert([400, 401, 403, 404].includes(response.status));
    });
}
async function cleanup() {
  server?.close();
  for (const f of assets)
    await perform("remove test asset", async () => {
      const result = await cloud.uploader.destroy(f.publicId, {
        type: "authenticated",
        resource_type: f.resourceType,
        invalidate: true,
      });
      assert(["ok", "not found"].includes(result.result));
    });
  if (m.connection.readyState === 1) {
    const db = m.connection.db;
    const owned = Object.values(m.models)
      .map((x) => x.collection.name)
      .filter((n) => n.startsWith(prefix));
    await Promise.all(
      owned.map(async (n) => {
        try {
          await db.collection(n).drop();
        } catch (e) {
          if (e.code !== 26) throw e;
        }
      }),
    );
    console.log("Removed temporary collections", owned.length);
  }
}
perform("live checks finished", test).finally(async () => {
  await perform("cleanup", cleanup);
  await m.disconnect();
});
