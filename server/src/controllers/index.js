const { wrap, oid, query, z } = require("../utils/api");
const { verifyToken, authenticate, authorize } = require("../middleware/auth");
const limits = require("../middleware/limits");
module.exports =
  (router) =>
  (method, path, role, schema, service, ...middleware) => {
    const guards =
      role === "public"
        ? limits.publicGuards(path)
        : [
            verifyToken,
            path === "/attempts/:id/answers" ? limits.autosave : limits.general,
            authenticate,
            ...(role === "both" ? [] : [authorize(role)]),
          ];
    router[method](
      path,
      ...guards,
      ...middleware,
      wrap(async (req, res) => {
        z.record(z.string(), oid).parse(req.params);
        req.filters = query.parse(req.query);
        req.body = (schema || z.strictObject({})).parse(req.body || {});
        const data = await service(req, res);
        if (!res.headersSent)
          res
            .status(method === "post" && path.endsWith("register") ? 201 : 200)
            .json({ success: true, data: data ?? null });
      }),
    );
  };
