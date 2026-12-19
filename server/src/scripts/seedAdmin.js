const env = require("../config/env"),
  { User } = require("../models");
async function seed() {
  const { name, email, password } =
    require("../validators/auth").register.parse({
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
  const user = await User.findOneAndUpdate(
    { email },
    {
      $setOnInsert: {
        name,
        email,
        passwordHash: await require("bcryptjs").hash(password, 12),
        role: "admin",
      },
    },
    { upsert: true, new: true },
  );
  if (user.role !== "admin") throw Error("Email belongs to a student");
}
module.exports = seed;
if (require.main === module)
  require("../config/db")(env.MONGODB_URI)
    .then(seed)
    .catch((error) => {
      console.error("Admin seed failed", error.name, error.code);
      process.exitCode = 1;
    })
    .finally(() => require("mongoose").disconnect());
