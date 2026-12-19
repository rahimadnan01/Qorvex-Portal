const { z, str, oid } = require("../utils/api");
const quiz = z.strictObject({
  title: str,
  description: z.string().max(30000).optional(),
  durationMinutes: z.number().int().min(1).max(300),
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  maxAttempts: z.number().int().min(1).max(100).optional(),
  shuffleQuestions: z.boolean().optional(),
  shuffleOptions: z.boolean().optional(),
  showResultsMode: z.enum(["immediate", "after_close", "manual"]).optional(),
  showCorrectAnswers: z.boolean().optional(),
  passMarks: z.number().nonnegative().optional(),
  isPublished: z.boolean().optional(),
  released: z.boolean().optional(),
});
const question = z.strictObject({
  type: z.enum(["single", "multiple", "truefalse", "short"]),
  text: z.string().trim().min(1).max(10000),
  options: z
    .array(z.union([str, z.strictObject({ _id: oid.optional(), text: str })]))
    .max(30)
    .default([]),
  correct: z.array(z.number().int().nonnegative()).optional(),
  correctOptionIds: z.array(oid).optional(),
  marks: z.number().positive().default(1),
  negativeMarks: z.number().nonnegative().default(0),
  explanation: z.string().max(4000).optional(),
});
const answers = z.strictObject({
  answers: z
    .array(
      z.strictObject({
        question: oid,
        selectedOptionIds: z.array(oid).max(30).default([]),
        textAnswer: z.string().max(5000).optional(),
      }),
    )
    .max(200),
});
module.exports = {
  quiz,
  question,
  answers,
  order: z.strictObject({ order: z.array(oid).max(200) }),
  bulk: z.strictObject({
    csv: z.string().optional(),
    questions: z.array(question).max(200).optional(),
  }),
  grade: z.strictObject({ question: oid, marks: z.number().nonnegative() }),
};
