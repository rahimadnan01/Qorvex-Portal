const cloud = require("cloudinary").v2,
  multer = require("multer"),
  { extname } = require("path"),
  { randomUUID } = require("crypto"),
  { check } = require("../utils/api");
const types =
  "zip rar 7z pdf doc docx ppt pptx txt md js jsx ts tsx py java cpp c html css json png jpg jpeg".split(
    " ",
  );
const size = Number(process.env.MAX_FILE_SIZE_MB || 10);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: size * 1048576, files: 3, fields: 25, fieldSize: 64000 },
}).fields([
  { name: "files[]", maxCount: 3 },
  { name: "files", maxCount: 3 },
  { name: "attachments", maxCount: 3 },
]);
const binary = {
  zip: ["zip"],
  rar: ["rar"],
  "7z": ["7z"],
  pdf: ["pdf"],
  doc: ["cfb", "doc"],
  ppt: ["cfb", "ppt"],
  docx: ["docx"],
  pptx: ["pptx"],
  png: ["png"],
  jpg: ["jpg"],
  jpeg: ["jpg"],
};
async function validate(f, rules) {
  const ext = extname(f.originalname).slice(1).toLowerCase();
  check(
    f.size > 0 &&
      types.includes(ext) &&
      (!rules.allowedTypes?.length || rules.allowedTypes.includes(ext)),
    422,
    "Empty file or unsupported extension",
  );
  check(
    f.size <= (rules.maxFileSizeMB || size) * 1048576,
    413,
    "File too large",
  );
  const { fileTypeFromBuffer } = await import("file-type");
  const type = await fileTypeFromBuffer(f.buffer).catch(() => null);
  const mime = f.mimetype;
  if (binary[ext]) {
    check(binary[ext].includes(type?.ext), 422, "Invalid file signature");
    check(
      [
        type.mime,
        "application/octet-stream",
        ...({
          zip: ["application/x-zip-compressed"],
          doc: ["application/msword"],
          ppt: ["application/vnd.ms-powerpoint"],
          rar: ["application/x-rar-compressed"],
        }[ext] || []),
      ].includes(mime),
      422,
      "Unexpected file type",
    );
  } else {
    check(
      !type &&
        !f.buffer.includes(0) &&
        require("node:buffer").isUtf8(f.buffer) &&
        /^(text\/|application\/(json|javascript|octet-stream|typescript|x-python|x-javascript)$)/.test(
          mime,
        ),
      422,
      "Invalid text file",
    );
  }
  return ext;
}
async function put(f, ext, folder) {
  check(process.env.CLOUDINARY_URL, 503, "Cloudinary is not configured");
  const image = ["jpg", "jpeg", "png"].includes(ext);
  const result = await new Promise((resolve, reject) =>
    cloud.uploader
      .upload_stream(
        {
          resource_type: image ? "auto" : "raw",
          type: "authenticated",
          public_id: folder + "/" + randomUUID() + (image ? "" : "." + ext),
        },
        (e, r) =>
          e
            ? reject(Object.assign(Error("Upload failed"), { status: 502 }))
            : resolve(r),
      )
      .end(f.buffer),
  );
  return {
    publicId: result.public_id,
    resourceType: result.resource_type,
    format: result.format,
    originalName: f.originalname.replace(/[^\w. -]/g, "_").slice(-180),
    size: f.size,
    mimeType: f.mimetype,
    uploadedAt: new Date(),
  };
}
async function remove(files) {
  for (const file of files)
    await cloud.uploader.destroy(file.publicId, {
      resource_type: file.resourceType,
      type: "authenticated",
      invalidate: true,
    });
}
/** Persist metadata only after every upload succeeds. */
async function save(req, path, rules, commit, required = false) {
  const files = Object.values(req.files || {}).flat(),
    done = [];
  check(!required || files.length, 422, "Attach a file");
  check(files.length <= (rules.maxFiles || 3), 413, "Too many files");
  const exts = await Promise.all(files.map((f) => validate(f, rules)));
  try {
    for (let i = 0; i < files.length; i++)
      done.push(await module.exports.put(files[i], exts[i], "portal/" + path));
    return await commit(done);
  } catch (e) {
    await module.exports.remove(done);
    throw e;
  }
}
function link(files, id) {
  const f = files.find((f) => String(f._id) === id);
  check(f, 404, "File not found");
  return {
    url: cloud.utils.private_download_url(
      f.publicId,
      f.resourceType === "image" ? f.format : undefined,
      {
        resource_type: f.resourceType,
        type: "authenticated",
        attachment: true,
        expires_at: Math.floor(Date.now() / 1000) + 120,
      },
    ),
  };
}
module.exports = { upload, types, size, save, remove, put, link };
