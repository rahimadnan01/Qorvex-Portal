const { z, str } = require("../utils/api"),
  { types, size } = require("../services/file");
const bool = z.union([
  z.boolean(),
  z.enum(["true", "false"]).transform((v) => v === "true"),
]);
const date = z.coerce.date();
const json = (s) =>
  z.preprocess((v) => {
    if (typeof v === "string") {
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    }
    return v;
  }, s);
const common = {
  description: z.string().max(30000).optional(),
  isPublished: bool.optional(),
};
const assignment = z.strictObject({
  ...common,
  title: str,
  dueAt: date,
  allowLate: bool.optional(),
  maxMarks: z.coerce.number().positive().optional(),
  maxFiles: z.coerce.number().int().min(1).max(3).optional(),
  maxFileSizeMB: z.coerce.number().positive().max(size).optional(),
  allowedTypes: json(z.array(z.enum(types))).optional(),
  publishAt: z
    .preprocess((v) => (v === "" ? null : v), date.nullable())
    .optional(),
});
const resource = z.strictObject({
  ...common,
  classTitle: str,
  topic: str,
  classDate: date,
  links: json(
    z
      .array(
        z.strictObject({ label: str, url: z.url({ protocol: /^https?$/ }) }),
      )
      .max(30),
  ).optional(),
});
module.exports = {
  assignment,
  resource,
  submit: z.strictObject({ note: z.string().max(4000).optional() }),
  review: z.strictObject({
    marks: z.coerce.number().nonnegative().optional(),
    feedback: z.string().max(4000).optional(),
    status: z.enum(["reviewed", "returned"]),
    version: z.number().optional(),
  }),
};
