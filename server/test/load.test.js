const s = require("./setup");
test("500 students, ten courses, 50 simultaneous starts, saves and submissions", async () => {
  expect(await require("./load")(s)).toBe(50);
});
