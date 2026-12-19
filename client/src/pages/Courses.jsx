import React, { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { BookOpen, ArrowUpRight } from "lucide-react";
import { Data, List, Action, Edit, date, Files } from "../components/ui";
import { act, csv } from "../api";
import Markdown from "react-markdown";
const description = ["description", "Description (Markdown)", "area", "", true],
  publish = ["isPublished", "Published", "checkbox"];
const courseFields = [
  ["title", "Course title"],
  description,
  ["enrollmentMode", "Enrollment", ["code", "open", "approval"]],
];
export function Courses({ base, admin }) {
  const [discover, set] = useState(false);
  return (
    <>
      <div className="row">
        <h1>Courses</h1>
        {admin ? (
          <Edit
            primary
            label="Create course"
            url="/courses"
            fields={courseFields}
          />
        ) : (
          <div className="actions">
            <button
              className={!discover ? "primary" : ""}
              onClick={() => set(false)}
            >
              My courses
            </button>
            <button
              className={discover ? "primary" : ""}
              onClick={() => set(true)}
            >
              Discover
            </button>
          </div>
        )}
      </div>
      <List
        key={String(discover)}
        path={
          admin ? "/courses" : discover ? "/courses/available" : "/courses/mine"
        }
        placeholder="Search courses"
      >
        {(rows) => (
          <div className="gridCards">
            {rows.map((c) => (
              <article key={c._id} className="card stack">
                <div className="banner">
                  <BookOpen />
                  <span>
                    {admin
                      ? c.status
                      : c.pending
                        ? "Pending"
                        : c.enrollmentMode}
                  </span>
                </div>
                <h3>{c.title}</h3>
                <p className="line-clamp-3">{c.description}</p>
                {discover ? (
                  c.pending ? (
                    <p>Awaiting approval</p>
                  ) : (
                    <Edit
                      label={
                        c.enrollmentMode === "approval"
                          ? "Request access"
                          : "Join course"
                      }
                      url={"/courses/" + c._id + "/enroll"}
                      fields={
                        c.enrollmentMode === "code"
                          ? [["code", "Enrollment code"]]
                          : []
                      }
                      button="Confirm"
                      onDone={() => set(false)}
                    />
                  )
                ) : (
                  <div className="actions">
                    <Link className="actions" to={base + "/courses/" + c._id}>
                      Open course <ArrowUpRight size={16} />
                    </Link>
                    {admin && (
                      <Action
                        className="danger"
                        url={"/courses/" + c._id + "/permanent"}
                        method="delete"
                        ask={`Permanently delete “${c.title}” and all related enrollments, course materials, quizzes, attempts, submissions, and uploaded files? This cannot be undone.`}
                      >
                        Delete course
                      </Action>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </List>
    </>
  );
}
const fields = {
  assignments: [
    ["title", "Assignment title"],
    description,
    ["dueAt", "Deadline", "datetime-local"],
    ["maxMarks", "Maximum marks", "number", 100, false, 1],
    ["allowLate", "Accept late work", "checkbox", true],
    [
      "allowedTypes",
      "Allowed extensions separated by commas (blank for default)",
      "text",
      "",
      true,
    ],
    ["maxFileSizeMB", "MB per file", "number", 10, false, 1],
    ["maxFiles", "Files per submission", "number", 3, false, 1],
    publish,
    ["publishAt", "Scheduled release", "datetime-local", "", true],
  ],
  resources: [
    ["classTitle", "Class title"],
    ["topic", "Topic"],
    ["classDate", "Date", "date"],
    description,
    ["links", "Links, one per line (label | https://…)", "area", "", true],
    publish,
  ],
  quizzes: [
    ["title", "Quiz title"],
    description,
    ["durationMinutes", "Minutes", "number", 20, false, 1],
    ["startAt", "Opens", "datetime-local"],
    ["endAt", "Closes", "datetime-local"],
    ["maxAttempts", "Attempts", "number", 1, false, 1],
    ["passMarks", "Pass marks", "number", 0, false, 0],
    ["shuffleQuestions", "Shuffle questions", "checkbox"],
    ["shuffleOptions", "Shuffle options", "checkbox"],
    ["showResultsMode", "Show results", ["immediate", "after_close", "manual"]],
    ["showCorrectAnswers", "Show correct answers with results", "checkbox"],
  ],
};
export function Editor({ type, url, item }) {
  const label = {
    assignments: "assignment",
    quizzes: "quiz",
    resources: "resource",
  }[type];
  return (
    <Edit
      primary={!item}
      label={item ? "Edit " + label : "New " + label}
      url={url}
      method={item ? "patch" : "post"}
      initial={{
        ...item,
        links: item?.links?.map((l) => l.label + " | " + l.url).join("\n"),
        allowedTypes: item?.allowedTypes?.join(", "),
      }}
      fields={fields[type]}
      upload={type !== "quizzes"}
      transform={(d) => {
        if (type === "resources")
          d.links = (d.links || "")
            .split("\n")
            .filter(Boolean)
            .map((line) => {
              const [a, b] = line.split("|").map((s) => s.trim());
              return { label: a, url: b || a };
            });
        if (type === "assignments") {
          d.allowedTypes = (d.allowedTypes || "")
            .split(",")
            .map((t) => t.trim().toLowerCase().replace(/^\./, ""))
            .filter(Boolean);
          if (item && !d.publishAt) d.publishAt = "";
        }
        return d;
      }}
    />
  );
}
function Content({ type, path, admin, base }) {
  const resource = type === "resources",
    quiz = type === "quizzes";
  return (
    <List
      path={path}
      sort={resource ? "-classDate" : "-createdAt"}
      toolbar={admin && <Editor type={type} url={path} />}
    >
      {(items) => (
        <div className="stack">
          {items.map((a, i) => {
            const url = "/" + type + "/" + a._id;
            return (
              <React.Fragment key={url}>
                {resource && a.classDate !== items[i - 1]?.classDate && (
                  <strong>{a.classDate.slice(0, 10)}</strong>
                )}
                <section className="card stack">
                  <div className="row">
                    <h3>
                      {resource ? a.classTitle + " · " + a.topic : a.title}
                    </h3>
                    <span className="pill">
                      {admin
                        ? a.isPublished
                          ? "Published"
                          : "Draft"
                        : a.submission?.status ||
                          (quiz
                            ? a.durationMinutes + " min"
                            : resource
                              ? "Material"
                              : "Assigned")}
                    </span>
                  </div>
                  {resource ? (
                    <>
                      <div className="markdown">
                        <Markdown>{a.description}</Markdown>
                      </div>
                      {a.links.map((l) => (
                        <a
                          key={l._id}
                          href={l.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {l.label} ↗
                        </a>
                      ))}
                      <Files path={url} files={a.files} />
                    </>
                  ) : (
                    <p>
                      {quiz
                        ? "Opens " +
                          date(a.startAt) +
                          " · Closes " +
                          date(a.endAt)
                        : "Due " +
                          date(a.dueAt) +
                          " · " +
                          a.maxMarks +
                          " marks"}
                    </p>
                  )}
                  <div className="actions">
                    {!resource && (
                      <Link
                        to={
                          base +
                          url +
                          (admin ? (quiz ? "/builder" : "/submissions") : "")
                        }
                      >
                        {admin
                          ? quiz
                            ? "Quiz builder"
                            : "Review submissions"
                          : quiz
                            ? "View quiz"
                            : "View assignment"}{" "}
                        →
                      </Link>
                    )}
                    {admin && (
                      <>
                        <Editor type={type} url={url} item={a} />
                        <Action
                          method="delete"
                          url={url}
                          ask="Delete this item and all related work permanently?"
                        >
                          Delete
                        </Action>
                      </>
                    )}
                  </div>
                </section>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </List>
  );
}
export function Course({ base, admin }) {
  const { id } = useParams(),
    navigate = useNavigate(),
    path = "/courses/" + id,
    [params, set] = useSearchParams();
  const tabs = [
      "overview",
      "assignments",
      "quizzes",
      "resources",
      ...(admin ? ["students", "gradebook"] : []),
    ],
    tab = tabs.includes(params.get("tab")) ? params.get("tab") : "overview";
  return (
    <Data path={path}>
      {(c) => (
        <>
          <Link to={base + "/courses"}>← All courses</Link>
          <h1>{c.title}</h1>
          <div className="tabs">
            {tabs.map((t) => (
              <button
                key={t}
                className={t === tab ? "selected" : ""}
                onClick={() => set({ tab: t })}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "overview" ? (
            <section className="card stack">
              <h3>About this course</h3>
              <div className="markdown">
                <Markdown>{c.description || "No description yet."}</Markdown>
              </div>
              {admin && (
                <>
                  <p>
                    Enrollment · {c.enrollmentMode}{" "}
                    {c.enrollmentMode === "code" && <b>{c.enrollmentCode}</b>}
                  </p>
                  <div className="actions">
                    <Edit
                      label="Edit course"
                      url={path}
                      fields={courseFields}
                      method="patch"
                      initial={c}
                    />
                    <Action
                      url={path}
                      body={{ regenerate: true }}
                      ask="Replace this enrollment code?"
                    >
                      New code
                    </Action>
                    {c.status === "active" ? (
                      <Action
                        url={path}
                        method="patch"
                        body={{ status: "archived" }}
                        ask="Archive and hide this course?"
                      >
                        Archive
                      </Action>
                    ) : (
                      <Action url={path} body={{ status: "active" }}>
                        Restore
                      </Action>
                    )}
                    <Action
                      className="danger"
                      url={path + "/permanent"}
                      method="delete"
                      ask={`Permanently delete “${c.title}” and all related enrollments, course materials, quizzes, attempts, submissions, and uploaded files? This cannot be undone.`}
                      onDone={() => navigate(base + "/courses")}
                    >
                      Delete course
                    </Action>
                  </div>
                </>
              )}
            </section>
          ) : tab === "students" ? (
            <List
              path={path + "/students"}
              toolbar={
                <Edit
                  primary
                  label="Add student"
                  url={path + "/students"}
                  fields={[["email", "Student email", "email"]]}
                />
              }
            >
              {(rows) =>
                rows.map((e) => (
                  <div className="card row" key={e._id}>
                    <Link to={base + "/students/" + e.student._id}>
                      {e.student.name} · {e.status}
                    </Link>
                    <div className="actions">
                      {e.status === "pending" && (
                        <Action
                          url={"/enrollments/" + e._id}
                          body={{ status: "active" }}
                        >
                          Approve
                        </Action>
                      )}
                      <Action
                        url={"/enrollments/" + e._id}
                        body={{ status: "removed" }}
                        ask="Remove this student?"
                      >
                        Remove
                      </Action>
                    </div>
                  </div>
                ))
              }
            </List>
          ) : tab === "gradebook" ? (
            <List
              path={path + "/gradebook"}
              toolbar={
                <button
                  onClick={() =>
                    act(() => csv(path + "/gradebook?format=csv"), null)
                  }
                >
                  Download CSV
                </button>
              }
            >
              {(rows) => (
                <div className="card overflow-auto">
                  <table>
                    <tbody>
                      {rows.map((row, i) => (
                        <tr key={i}>
                          {row.map((v, j) => (
                            <td key={j}>{v ?? "—"}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </List>
          ) : (
            <Content
              key={tab}
              type={tab}
              path={path + "/" + tab}
              admin={admin}
              base={base}
            />
          )}
        </>
      )}
    </Data>
  );
}
