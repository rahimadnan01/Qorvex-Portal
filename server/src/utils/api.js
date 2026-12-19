const { z } = require("zod");
const check = (ok, status = 403, message = "Access denied") => {
  if (!ok) throw Object.assign(Error(message), { status });
};
const oid = z.string().regex(/^[a-f0-9]{24}$/i),
  str = z.string().trim().min(1).max(200),
  email = z.string().trim().toLowerCase().email(),
  password = z
    .string()
    .min(8)
    .regex(/[a-z]/i)
    .regex(/\d/)
    .refine((s) => Buffer.byteLength(s) <= 72, "Use at most 72 bytes");
const query = z
  .object({
    q: z.string().trim().max(100).default(""),
    topic: str.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    page: z.coerce.number().int().positive().max(100000).default(1),
    sort: z
      .enum([
        "createdAt",
        "-createdAt",
        "title",
        "name",
        "dueAt",
        "-classDate",
        "order",
      ])
      .default("-createdAt"),
    format: z.literal("csv").optional(),
    status: z
      .enum(["late", "submitted", "reviewed", "missing", "returned"])
      .optional(),
  })
  .strict();
const search = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
function list(req, model, filter, fields = ["title"], select = "") {
  const { q, limit, page, sort } = req.filters;
  if (q) filter.$or = fields.map((k) => ({ [k]: search(q) }));
  return model
    .find(filter)
    .select(select)
    .sort(sort + " _id")
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();
}
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
async function get(model, id, filter = {}) {
  const doc = await model.findOne({ _id: id, ...filter }).lean();
  check(doc, 404, "Record not found");
  return doc;
}
module.exports = {
  z,
  check,
  oid,
  str,
  email,
  password,
  query,
  list,
  search,
  wrap,
  get,
};
