import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import Markdown from "react-markdown";
import {
  Data,
  List,
  Files,
  Form,
  Action,
  Back,
  date,
  Edit,
  Empty,
} from "../components/ui";
import { send, act, accept, restore } from "../api";
function Submission({ s }) {
  return (
    <div className="stack">
      <div className="row">
        <h3>
          Version {s.version} {s.isLate ? "· Late" : ""}
        </h3>
        <span className="pill">{s.status}</span>
      </div>
      <p>{s.note}</p>
      <Files files={s.files} path={"/submissions/" + s._id} />
      {s.reviewedAt && (
        <div className="notice">
          <strong>Feedback · {s.marks ?? "Ungraded"}</strong>
          <p>{s.feedback}</p>
        </div>
      )}
      {s.history?.map((h) => (
        <details key={h.version}>
          <summary>
            Version {h.version} · {date(h.submittedAt)}
          </summary>
          <p>{h.note}</p>
          <Files files={h.files} path={"/submissions/" + s._id} />
        </details>
      ))}
    </div>
  );
}
function Reviews({ rows }) {
  const [idx, set] = useState(0),
    [checked, select] = useState([]);
  const s = rows[Math.min(idx, rows.length - 1)];
  return (
    <div className="columns">
      <div className="card stack">
        <button
          disabled={!checked.length}
          onClick={() =>
            act(async () => {
              for (const r of rows.filter((x) => checked.includes(x._id)))
                await send("patch", "/submissions/" + r._id + "/review", {
                  version: r.version,
                  status: "reviewed",
                });
              select([]);
            })
          }
        >
          Mark selected as reviewed
        </button>
        {rows.map((r, i) => (
          <div className="actions" key={r.student._id}>
            {r._id && (
              <input
                aria-label={"Select " + r.student.name}
                type="checkbox"
                checked={checked.includes(r._id)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...checked, r._id]
                      : checked.filter((k) => k !== r._id),
                  )
                }
              />
            )}
            <button className={r === s ? "primary" : ""} onClick={() => set(i)}>
              {r.student.name} · {r.status}
            </button>
          </div>
        ))}
      </div>
      <section className="card stack">
        <div className="row">
          <button disabled={!idx} onClick={() => set(idx - 1)}>
            Previous
          </button>
          <button
            disabled={idx >= rows.length - 1}
            onClick={() => set(idx + 1)}
          >
            Next
          </button>
        </div>
        <h2>{s.student.name}</h2>
        <p>{s.student.email}</p>
        {s._id && (
          <>
            <Submission s={s} />
            <Form
              key={s._id + s.version}
              method="patch"
              url={"/submissions/" + s._id + "/review"}
              initial={{
                ...s,
                status: s.status === "returned" ? "returned" : "reviewed",
              }}
              transform={(d) => ({ ...d, version: s.version })}
              fields={[
                ["marks", "Marks", "number", "", true, 0],
                ["feedback", "Feedback", "area", "", true],
                ["status", "Status", ["reviewed", "returned"]],
              ]}
              button="Save review"
            />
          </>
        )}
      </section>
    </div>
  );
}
export function Work({ admin, base }) {
  const path = "/assignments/" + useParams().id,
    [filter, set] = useState("");
  return (
    <Data path={path}>
      {(a) => (
        <>
          <Back base={base} id={a.course} />
          <h1>{a.title}</h1>
          <section className="card stack">
            <p>
              Due {date(a.dueAt)} · {a.maxMarks} marks · Late work{" "}
              {a.allowLate ? "accepted" : "closed"}
            </p>
            <div className="markdown">
              <Markdown>{a.description}</Markdown>
            </div>
            <Files path={path} files={a.attachments} />
          </section>
          {admin ? (
            <>
              <h2>Submissions</h2>
              <List
                key={filter}
                path={
                  path + "/submissions" + (filter ? "?status=" + filter : "")
                }
                toolbar={
                  <select
                    aria-label="Filter submissions"
                    className="w-auto"
                    value={filter}
                    onChange={(e) => set(e.target.value)}
                  >
                    <option value="">All submissions</option>
                    {[
                      "submitted",
                      "late",
                      "reviewed",
                      "returned",
                      "missing",
                    ].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                }
              >
                {(rows) => <Reviews rows={rows} />}
              </List>
            </>
          ) : (
            <Data path={path + "/submission"}>
              {(s) => (
                <div className="columns">
                  <section className="card stack">
                    <h2>Your submission</h2>
                    {s ? (
                      <Submission s={s} />
                    ) : (
                      <Empty>Nothing submitted yet</Empty>
                    )}
                  </section>
                  <section className="card stack">
                    <h2>{s ? "Resubmit" : "Submit work"}</h2>
                    {!a.allowLate && Date.now() > Date.parse(a.dueAt) ? (
                      <p>Deadline passed</p>
                    ) : (
                      <Form
                        key={s?.version}
                        method="put"
                        url={path + "/submission"}
                        upload
                        fields={[
                          ["note", "Note to instructor", "area", "", true],
                        ]}
                        hint={
                          a.maxFiles +
                          " files · " +
                          a.maxFileSizeMB +
                          " MB each · " +
                          (a.allowedTypes.join(", ") ||
                            "Code, archives, images or documents")
                        }
                        button="Submit files"
                      />
                    )}
                  </section>
                </div>
              )}
            </Data>
          )}
        </>
      )}
    </Data>
  );
}
export function Students() {
  return (
    <>
      <h1>Students</h1>
      <List path="/admin/students" placeholder="Search by name or email">
        {(rows) => (
          <section className="card">
            {rows.map((u) => (
              <div className="item row" key={u._id}>
                <Link to={"/admin/students/" + u._id}>
                  {u.name}
                  <p>{u.email}</p>
                </Link>
                <span className="pill">
                  {u.isActive ? "Active" : "Blocked"}
                </span>
              </div>
            ))}
          </section>
        )}
      </List>
    </>
  );
}
export function Progress() {
  const path = "/admin/students/" + useParams().id;
  return (
    <Data path={path + "/progress"}>
      {({ user: u, assignments, quizzes, courses }) => (
        <>
          <Link to="/admin/students">← Students</Link>
          <h1>{u.name}</h1>
          <p>{u.email}</p>
          <div className="actions">
            <Action
              url={path}
              ask="Change this account’s access?"
              body={{ isActive: !u.isActive }}
            >
              {u.isActive ? "Deactivate" : "Activate"}
            </Action>
            <Action method="post" url="/auth/forgot" body={{ email: u.email }}>
              Send reset email
            </Action>
          </div>
          <section className="card">
            <h3>Courses</h3>
            {courses.map((e) => (
              <div className="item row" key={e._id}>
                {e.course?.title}
                <Action
                  url={"/enrollments/" + e._id}
                  ask="Remove this enrollment?"
                  body={{ status: "removed" }}
                >
                  Remove
                </Action>
              </div>
            ))}
          </section>
          <section className="card">
            <h3>Assignments · {assignments.length}</h3>
            {assignments.map((a) => (
              <p className="item" key={a._id}>
                {a.assignment?.title} · {a.status} · {a.marks ?? "—"}/
                {a.assignment?.maxMarks}
              </p>
            ))}
          </section>
          <section className="card">
            <h3>Quizzes</h3>
            {quizzes.map((a) => (
              <p className="item" key={a._id}>
                {a.quiz?.title} · {a.status} · {a.score ?? "—"}/
                {a.quiz?.totalMarks}
              </p>
            ))}
          </section>
        </>
      )}
    </Data>
  );
}
export function Profile({ user }) {
  return (
    <>
      <h1>Profile</h1>
      <div className="card stack">
        <h2>{user.name}</h2>
        <p>{user.email}</p>
        <div className="actions">
          <Edit
            label="Edit name"
            fields={[["name", "Full name"]]}
            initial={user}
            method="patch"
            url="/auth/me"
            onDone={() => restore()}
          />
          <Edit
            label="Change password"
            fields={[
              ["currentPassword", "Current password", "password"],
              ["password", "New password", "password"],
            ]}
            method="patch"
            url="/auth/change-password"
            onDone={() => accept(null)}
          />
          <button
            onClick={() =>
              act(async () => {
                await send("post", "/auth/logout-all");
                accept(null);
              })
            }
          >
            Sign out everywhere
          </button>
        </div>
      </div>
    </>
  );
}
