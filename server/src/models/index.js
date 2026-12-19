const { Schema, model } = require("mongoose");
const id = Schema.Types.ObjectId,
  ref = (name) => ({ type: id, ref: name, index: true, required: true }),
  choice = (values) => ({ type: String, enum: values, default: values[0] });
function define(name, fields, ...indexes) {
  const schema = new Schema(fields, { timestamps: true });
  for (const [keys, opts] of indexes) schema.index(keys, opts);
  return (exports[name] = model(name, schema));
}
define("User", {
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 80,
  },
  email: { type: String, required: true, lowercase: true, unique: true },
  passwordHash: { type: String, select: false, required: true },
  role: choice(["student", "admin"]),
  isActive: { type: Boolean, default: true },
  tokenVersion: { type: Number, default: 0 },
  lastLoginAt: Date,
  resetHash: { type: String, select: false },
  resetUntil: { type: Date, select: false },
});
define("RefreshToken", {
  user: ref("User"),
  tokenHash: { type: String, unique: true },
  expiresAt: { type: Date, expires: 0 },
  userAgent: String,
  ip: String,
  revokedAt: Date,
  replacedByTokenHash: String,
  version: Number,
});
define("Failure", {
  key: { type: String, unique: true },
  count: Number,
  until: { type: Date, expires: 0 },
});

define("Course", {
  title: { type: String, required: true },
  description: String,
  slug: { type: String, unique: true },
  coverImage: { url: String, publicId: String },
  enrollmentMode: choice(["code", "open", "approval"]),
  enrollmentCode: String,
  status: choice(["active", "archived", "deleting"]),
  createdBy: ref("User"),
});
define(
  "Enrollment",
  {
    student: ref("User"),
    course: ref("Course"),
    status: choice(["pending", "active", "removed"]),
  },
  [{ student: 1, course: 1 }, { unique: true }],
  [{ course: 1, status: 1 }],
);

const file = new Schema({
  publicId: String,
  originalName: String,
  size: Number,
  mimeType: String,
  uploadedAt: Date,
  resourceType: String,
  format: String,
});
const content = {
  course: ref("Course"),
  createdBy: ref("User"),
  description: String,
  isPublished: { type: Boolean, default: false },
};
define(
  "Resource",
  {
    ...content,
    classTitle: String,
    topic: String,
    classDate: Date,
    files: [file],
    links: [{ label: String, url: String }],
  },
  [{ course: 1, isPublished: 1, classDate: -1 }],
);
define(
  "Assignment",
  {
    ...content,
    title: { type: String, required: true },
    attachments: [file],
    dueAt: Date,
    allowLate: { type: Boolean, default: true },
    maxMarks: { type: Number, default: 100 },
    allowedTypes: [String],
    maxFileSizeMB: { type: Number, default: 10 },
    maxFiles: { type: Number, default: 3 },
    publishAt: Date,
  },
  [{ course: 1, isPublished: 1, dueAt: 1 }],
);
define(
  "Submission",
  {
    assignment: ref("Assignment"),
    course: ref("Course"),
    student: ref("User"),
    files: [file],
    note: String,
    version: { type: Number, default: 1 },
    history: [
      { files: [file], note: String, submittedAt: Date, version: Number },
    ],
    submittedAt: Date,
    isLate: Boolean,
    status: choice(["submitted", "reviewed", "returned"]),
    marks: Number,
    feedback: String,
    reviewedAt: Date,
    reviewedBy: { type: id, ref: "User" },
  },
  [{ assignment: 1, student: 1 }, { unique: true }],
  [{ course: 1, status: 1 }],
);

define(
  "Quiz",
  {
    course: ref("Course"),
    createdBy: ref("User"),
    title: String,
    description: String,
    durationMinutes: Number,
    startAt: Date,
    endAt: Date,
    maxAttempts: { type: Number, default: 1 },
    shuffleQuestions: Boolean,
    shuffleOptions: Boolean,
    showResultsMode: choice(["immediate", "after_close", "manual"]),
    showCorrectAnswers: Boolean,
    passMarks: Number,
    totalMarks: { type: Number, default: 0 },
    isPublished: { type: Boolean, default: false },
    released: Boolean,
  },
  [{ course: 1, isPublished: 1, endAt: 1 }],
);
define(
  "Question",
  {
    quiz: ref("Quiz"),
    type: choice(["single", "multiple", "truefalse", "short"]),
    text: String,
    options: [{ text: String }],
    correctOptionIds: [id],
    marks: Number,
    negativeMarks: Number,
    explanation: String,
    order: Number,
  },
  [{ quiz: 1, order: 1 }],
);
define(
  "Attempt",
  {
    quiz: ref("Quiz"),
    student: ref("User"),
    attemptNo: Number,
    startedAt: Date,
    expiresAt: Date,
    questionOrder: [id],
    optionOrder: [[id]],
    questionTypes: [String],
    answers: [
      {
        _id: false,
        question: id,
        selectedOptionIds: [id],
        textAnswer: String,
        marksAwarded: Number,
      },
    ],
    status: choice(["in_progress", "submitted", "auto_submitted"]),
    submittedAt: Date,
    score: Number,
    revision: { type: Number, default: 0 },
  },
  [{ quiz: 1, student: 1, attemptNo: 1 }, { unique: true }],
  [{ status: 1, expiresAt: 1 }],
);
