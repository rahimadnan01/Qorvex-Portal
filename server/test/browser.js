const { chromium } = require("playwright");
const assert = require("assert/strict");
require("./isolated")(async (server, url) => {
  const browser = await chromium.launch({ channel: "msedge" });
  const errors = [];
  const page = async (width, height) => {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    p.on("response", (r) => {
      if (r.status() >= 400 && !r.url().endsWith("refresh"))
        console.error(r.status(), r.url());
    });
    return p;
  };
  const click = (p, name) => p.getByText(name, { exact: true }).first().click();
  const fill = (p, key, v) => p.locator('[name="' + key + '"]:visible').fill(v);
  const screenshot = async (p, name) => {
    await p.evaluate(() => document.fonts.ready);
    await p
      .getByText("Saved", { exact: true })
      .first()
      .waitFor({ state: "hidden" });
    await p.screenshot({ path: ".local/" + name + ".png", fullPage: false });
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      p.viewportSize().width,
    );
  };
  const a = await page(1366, 850),
    s = await page(390, 844);
  try {
    await a.goto(url + "/login");
    await fill(a, "email", process.env.ADMIN_EMAIL);
    await fill(a, "password", process.env.ADMIN_PASSWORD);
    await click(a, "Sign in");
    await click(a, "Courses");
    await click(a, "Create course");
    await fill(a, "title", "Web Development");
    await fill(
      a,
      "description",
      "Build responsive websites with JavaScript and React.",
    );
    await click(a, "Save");
    await a.getByText("Open course").click();
    await a.getByText("New code").waitFor();
    const code = await a.locator(".card b").innerText();
    await click(a, "assignments");
    await click(a, "New assignment");
    await fill(a, "title", "Build a portfolio");
    await fill(a, "dueAt", "2030-01-01T10:00");
    await a.locator("[name=isPublished]:visible").check();
    await click(a, "Save");
    await a.getByText("Review submissions").waitFor();
    await click(a, "quizzes");
    await click(a, "New quiz");
    await fill(a, "title", "JavaScript basics");
    await fill(a, "startAt", "2024-01-01T10:00");
    await fill(a, "endAt", "2030-01-01T10:00");
    await click(a, "Save");
    await a.getByText("Quiz builder").click();
    await click(a, "Add question");
    await fill(a, "text", "Pick A");
    await fill(a, "options", "A\nB");
    await fill(a, "correct", "1");
    await click(a, "Save");
    await a.getByText("Pick A").waitFor();
    await click(a, "Publish");
    await a.getByText("Unpublish").waitFor();
    await click(a, "Overview");
    await a.getByText("Build a portfolio").waitFor();
    await screenshot(a, "admin");
    console.log("Admin workflows passed");
    await s.goto(url + "/register");
    await fill(s, "name", "Sara Khan");
    await fill(s, "email", "sara@orbit.example");
    await fill(s, "password", process.env.ADMIN_PASSWORD);
    await click(s, "Create account");
    await click(s, "Courses");
    await click(s, "Discover");
    await click(s, "Join course");
    await fill(s, "code", code);
    await click(s, "Confirm");
    await s.getByText("Open course").waitFor();
    await click(s, "Dashboard");
    await s.getByText("Build a portfolio").waitFor();
    await screenshot(s, "student");
    await s.getByRole("link", { name: /JavaScript basics/ }).click();
    await click(s, "Start quiz");
    await click(s, "A");
    await s.getByText("Saving…").waitFor();
    await s.getByText("Saved", { exact: true }).waitFor();
    await s.reload();
    await click(s, "Resume quiz");
    await s.locator("input:checked").waitFor();
    assert.equal(await s.locator("input:checked").count(), 1);
    s.on("dialog", (d) => d.accept());
    await click(s, "Submit quiz");
    await s.getByText("Score · 1 / 1").waitFor();
    await screenshot(s, "result");
    assert.deepEqual(errors, []);
    console.log(
      "Student mobile registration, enrollment, autosave, reload and scoring passed",
    );
  } catch (e) {
    console.error(
      (await a.locator("body").innerText()).slice(-420),
      (await s.locator("body").innerText()).slice(-420),
    );
    throw e;
  } finally {
    await browser.close();
  }
});
