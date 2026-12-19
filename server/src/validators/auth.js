const { z, str, email, password } = require("../utils/api");
const name = str.min(2).max(80);
module.exports = {
  register: z.strictObject({ name, email, password }),
  login: z.strictObject({ email, password: z.string().max(100) }),
  profile: z.strictObject({ name }),
  change: z.strictObject({ currentPassword: str, password }),
  forgot: z.strictObject({ email }),
  reset: z.strictObject({ token: str, password }),
};
