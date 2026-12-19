import React, { useState, useEffect, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import Markdown from "react-markdown";
import toast from "react-hot-toast";
import { Flag, Timer } from "lucide-react";
import { Data, Action, Back, Edit, Modal, date, List } from "../components/ui";
import { act, send, csv, cache } from "../api";
import { Editor } from "./Courses";
function QuestionEditor({ q, path }) {
  const initial = q
    ? {
        ...q,
        options: q.options.map((o) => o.text).join("\n"),
        correct: q.options
          .map((o, i) => (q.correctOptionIds.includes(o._id) ? i + 1 : null))
          .filter(Boolean)
          .join(","),
      }
    : undefined;
  return (
    <Edit
      primary={!q}
      label={q ? "Edit" : "Add question"}
      url={q ? "/questions/" + q._id : path + "/questions"}
      method={q ? "patch" : "post"}
      initial={initial}
      fields={[
        ["type", "Type", ["single", "multiple", "truefalse", "short"]],
        ["text", "Question (Markdown)", "area"],
        [
          "options",
          "Options, one per line. Leave blank for short answers.",
          "area",
          "",
          true,
        ],
        [
          "correct",
          "Correct option numbers, starting at 1 (e.g. 1,3)",
          "text",
          "",
          true,
        ],
        ["marks", "Marks", "number", 1, false, 0],
        ["negativeMarks", "Wrong answer penalty", "number", 0, false, 0],
        ["explanation", "Explanation", "area", "", true],
      ]}
      transform={(d) => ({
        ...d,
        options:
          d.type === "short"
            ? []
            : d.type === "truefalse"
              ? ["True", "False"]
              : (d.options || "").split("\n").filter(Boolean),
        correct:
          d.type === "short"
            ? []
            : (d.correct || "").split(",").map((i) => Number(i) - 1),
      })}
    />
  );
}
function Question({ q, answer = {}, change, disabled = false }) {
  const ids = answer.selectedOptionIds || [],
    multiple = q.type === "multiple";
  return (
    <div className="stack">
      <div className="markdown">
        <Markdown>{q.text}</Markdown>
      </div>
      {q.type === "short" ? (
        <textarea
          rows={5}
          aria-label="Your answer"
          disabled={disabled}
          value={answer.textAnswer || ""}
          onChange={(e) => change({ textAnswer: e.target.value })}
        />
      ) : (
        q.options.map((o) => (
          <label
            className={"option " + (ids.includes(o._id) ? "chosen" : "")}
            key={o._id}
          >
            <input
              type={multiple ? "checkbox" : "radio"}
              disabled={disabled}
              checked={ids.includes(o._id)}
              onChange={(e) =>
                change({
                  selectedOptionIds: multiple
                    ? e.target.checked
                      ? [...ids, o._id]
                      : ids.filter((id) => id !== o._id)
                    : [o._id],
                })
              }
            />
            {o.text}
            {q.correctOptionIds?.includes(o._id) && (
              <span className="pill">Correct</span>
            )}
          </label>
        ))
      )}
      {q.explanation && <p>{q.explanation}</p>}
    </div>
  );
}
function Builder({ q, path }) {
  const order = q.questions.map((r) => r._id);
  function move(i, n) {
    const ids = [...order];
    ids.splice(i + n, 0, ...ids.splice(i, 1));
    act(() => send("put", path + "/questions/reorder", { order: ids }));
  }
  return (
    <>
      <div className="actions">
        <Editor type="quizzes" item={q} url={path} />
        <Action url={path} body={{ isPublished: !q.isPublished }}>
          {q.isPublished ? "Unpublish" : "Publish"}
        </Action>
        <Modal label="Student preview">
          {() =>
            q.questions.map((r) => (
              <section className="card" key={r._id}>
                <Question
                  q={{ ...r, explanation: null, correctOptionIds: null }}
                  disabled
                />
              </section>
            ))
          }
        </Modal>
        <Link to={"/admin" + path + "/results"}>Results →</Link>
      </div>
      {!q.isPublished && (
        <div className="actions">
          <QuestionEditor path={path} />
          <Edit
            label="Bulk import"
            fields={[
              [
                "data",
                "CSV or JSON array (zero-based correct indices)",
                "area",
              ],
            ]}
            transform={({ data }) =>
              data.trim().startsWith("[")
                ? { questions: JSON.parse(data) }
                : { csv: data }
            }
            url={path + "/questions/import"}
          />
        </div>
      )}
      {q.questions.map((r, i) => (
        <section key={r._id} className="card stack">
          <b>
            Question {i + 1} · {r.marks} {r.marks === 1 ? "mark" : "marks"}
          </b>
          <Question q={r} disabled />
          {!q.isPublished && (
            <div className="actions">
              <button disabled={!i} onClick={() => move(i, -1)}>
                Move up
              </button>
              <button
                disabled={i === order.length - 1}
                onClick={() => move(i, 1)}
              >
                Move down
              </button>
              <QuestionEditor q={r} path={path} />
              <Action
                url={"/questions/" + r._id}
                method="delete"
                ask="Delete this question?"
              >
                Delete
              </Action>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
function Results({ q, path }) {
  return (
    <>
      <div className="actions">
        <Link to={"/admin" + path + "/builder"}>← Builder</Link>
        <button onClick={() => act(() => csv(path + "/export"), null)}>
          Export CSV
        </button>
        {q.showResultsMode === "manual" && (
          <Action url={path} body={{ released: !q.released }}>
            {q.released ? "Hide results" : "Release results"}
          </Action>
        )}
      </div>
      <Data path={path + "/analytics"}>
        {(rows) => (
          <section className="card stack">
            <h3>Question accuracy</h3>
            {q.questions.map((r, i) => {
              const stats = rows.find((s) => s._id === r._id);
              return (
                <div key={r._id}>
                  Q{i + 1} ·{" "}
                  {stats
                    ? Math.round((100 * stats.correct) / stats.total) + "%"
                    : "—"}{" "}
                  · {r.text}
                </div>
              );
            })}
          </section>
        )}
      </Data>
      <List path={path + "/attempts"}>
        {(rows) =>
          rows.map((a) => (
            <section className="card stack" key={a._id}>
              <h3>
                {a.student.name} · {a.score ?? "—"}/{q.totalMarks}
              </h3>
              <p>
                Attempt {a.attemptNo} · {a.status}{" "}
                {a.submittedAt &&
                  " · " +
                    Math.round(
                      (Date.parse(a.submittedAt) - Date.parse(a.startedAt)) /
                        1000,
                    ) +
                    " seconds"}
              </p>
              {a.status !== "in_progress" &&
                q.questions
                  .filter((r) => r.type === "short")
                  .map((r) => {
                    const answer = a.answers.find((b) => b.question === r._id);
                    return (
                      <div key={r._id}>
                        <b>{r.text}</b>
                        <p>{answer?.textAnswer || "No response"}</p>
                        <Edit
                          label={
                            "Grade · " +
                            (answer?.marksAwarded ?? "—") +
                            "/" +
                            r.marks
                          }
                          fields={[["marks", "Marks", "number", 0, false, 0]]}
                          url={"/attempts/" + a._id + "/grade"}
                          method="patch"
                          transform={(data) => ({ ...data, question: r._id })}
                        />
                      </div>
                    );
                  })}
            </section>
          ))
        }
      </List>
    </>
  );
}
function QuizTimer({ attempt, finish }) {
  const [left, set] = useState(() =>
    Math.max(0, Date.parse(attempt.expiresAt) - Date.parse(attempt.serverNow)),
  );
  const end = useRef(performance.now() + left),
    callback = useRef(finish);
  callback.current = finish;
  useEffect(() => {
    const interval = setInterval(() => {
      const remaining = Math.max(0, end.current - performance.now());
      set(remaining);
      if (!remaining) {
        clearInterval(interval);
        callback.current();
      }
    }, 250);
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);
  const seconds = Math.ceil(left / 1000);
  return (
    <strong
      className="actions"
      style={{ color: seconds <= 60 ? "#c73948" : "#5035c6" }}
    >
      <Timer size={19} />
      {seconds <= 60 ? "Final minute " : ""}
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </strong>
  );
}
function Attempt({ a, done }) {
  const [i, set] = useState(0),
    [flags, flag] = useState([]),
    [answers, update] = useState(
      Object.fromEntries(a.answers.map((r) => [r.question, r])),
    ),
    [status, saveStatus] = useState("Saved"),
    [busy, lock] = useState(false);
  const q = a.questions[i],
    path = "/attempts/" + a._id,
    latest = useRef(answers),
    timer = useRef(),
    chain = useRef(Promise.resolve()),
    dirty = useRef(false),
    submitting = useRef(false);
  function save() {
    clearTimeout(timer.current);
    if (!dirty.current) return chain.current;
    const payload = latest.current;
    dirty.current = false;
    chain.current = chain.current
      .catch(() => {})
      .then(() =>
        send("patch", path + "/answers", { answers: Object.values(payload) }),
      )
      .then(() => {
        if (payload === latest.current) saveStatus("Saved");
      })
      .catch((e) => {
        dirty.current = true;
        saveStatus("Save failed · retry");
        throw e;
      });
    return chain.current;
  }
  useEffect(
    () => () => {
      save().catch(() => {});
    },
    [],
  );
  function change(data) {
    const next = { ...latest.current, [q._id]: { question: q._id, ...data } };
    latest.current = next;
    update(next);
    dirty.current = true;
    saveStatus("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save().catch(() => {}), 900);
  }
  async function finish(auto) {
    if (submitting.current || (!auto && !confirm("Submit your quiz now?")))
      return;
    submitting.current = true;
    lock(true);
    try {
      await save().catch((e) => {
        if (!auto) throw e;
      });
      await send("post", path + "/submit");
      done(a._id);
    } catch (e) {
      toast.error(e.message);
      lock(false);
      submitting.current = false;
    }
  }
  return (
    <div className="card stack">
      <div className="row">
        <QuizTimer attempt={a} finish={() => finish(true)} />
        <button onClick={() => save().catch(() => {})}>{status}</button>
      </div>
      <div className="actions">
        {a.questions.map((r, j) => (
          <button
            className={i === j ? "primary" : ""}
            key={r._id}
            onClick={() => set(j)}
          >
            {j + 1}
            {flags.includes(j)
              ? " ⚑"
              : answers[r._id]?.selectedOptionIds?.length ||
                  answers[r._id]?.textAnswer
                ? " ✓"
                : ""}
          </button>
        ))}
      </div>
      <div className="row">
        <b>
          Question {i + 1} of {a.questions.length} · {q.marks} {q.marks === 1 ? "mark" : "marks"}
        </b>
        <button
          onClick={() =>
            flag(
              flags.includes(i) ? flags.filter((n) => n !== i) : [...flags, i],
            )
          }
        >
          <Flag size={16} />
          {flags.includes(i) ? "Unflag" : "Flag"}
        </button>
      </div>
      <Question q={q} answer={answers[q._id]} change={change} disabled={busy} />
      <div className="row">
        <button disabled={!i} onClick={() => set(i - 1)}>
          Previous
        </button>
        {i < a.questions.length - 1 && (
          <button onClick={() => set(i + 1)}>Next</button>
        )}
        <button
          className="primary"
          disabled={busy}
          onClick={() => finish(false)}
        >
          Submit quiz
        </button>
      </div>
    </div>
  );
}
function StudentQuiz({ q, path }) {
  const [attempt, set] = useState(),
    [result, show] = useState();
  function done(id) {
    cache.invalidateQueries();
    set(null);
    show(id);
  }
  if (attempt) return <Attempt a={attempt} done={done} />;
  if (result)
    return (
      <>
        <button onClick={() => show(null)}>← All attempts</button>
        <Data path={"/attempts/" + result + "/result"}>
          {(r) =>
            r.pending ? (
              <p>Results have not been released yet.</p>
            ) : (
              <>
                <h2>
                  Score · {r.score} / {r.totalMarks}
                </h2>
                {r.manualPending ? (
                  <p>Awaiting manual grading</p>
                ) : (
                  r.passMarks > 0 && (
                    <p>
                      {r.score >= r.passMarks ? "Passed" : "Below pass mark"}
                    </p>
                  )
                )}
                {r.questions.map((item) => (
                  <div className="card stack" key={item._id}>
                    <Question
                      q={item}
                      answer={r.answers.find((a) => a.question === item._id)}
                      disabled
                    />
                  </div>
                ))}
              </>
            )
          }
        </Data>
      </>
    );
  const current = q.attempts.find((a) => a.status === "in_progress");
  return (
    <section className="card stack">
      <p>{q.description}</p>
      <p>
        Open {date(q.startAt)} to {date(q.endAt)}. The timer continues when you
        leave. Answers save automatically.
      </p>
      {(current || q.attempts.length < q.maxAttempts) && (
        <button
          className="primary"
          onClick={() =>
            act(async () => set(await send("post", path + "/attempts")), null)
          }
        >
          {current ? "Resume quiz" : "Start quiz"}
        </button>
      )}
      {q.attempts.map((a) => (
        <button key={a._id} onClick={() => show(a._id)}>
          Attempt {a.attemptNo} · {a.status} · View result
        </button>
      ))}
    </section>
  );
}
export default function Quiz({ admin, base, results }) {
  const path = "/quizzes/" + useParams().id;
  return (
    <Data path={path}>
      {(q) => (
        <>
          <Back base={base} id={q.course} />
          <h1>{q.title}</h1>
          <p>
            {q.durationMinutes} min · {q.totalMarks} {q.totalMarks === 1 ? "mark" : "marks"} · {q.maxAttempts}{" "}
            {q.maxAttempts === 1 ? "attempt" : "attempts"}
          </p>
          {admin ? (
            results ? (
              <Results q={q} path={path} />
            ) : (
              <Builder q={q} path={path} />
            )
          ) : (
            <StudentQuiz q={q} path={path} />
          )}
        </>
      )}
    </Data>
  );
}
