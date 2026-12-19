import React from "react";
import { Link } from "react-router-dom";
import {
  Users,
  BookOpen,
  ClipboardCheck,
  Timer,
  ChevronRight,
  CalendarDays,
  NotebookPen,
} from "lucide-react";
import { Data, Empty, date } from "../components/ui";
export default function Home({ admin, base, user }) {
  return (
    <Data path={admin ? "/admin/overview" : "/me/dashboard"}>
      {(d) => {
        const stats = admin
          ? [
              [Users, d.students, "Students"],
              [BookOpen, d.courses.length, "Active courses"],
              [ClipboardCheck, d.pending, "To review"],
              [Timer, d.running, "Live quizzes"],
            ]
          : [
              [BookOpen, d.courses.length, "My courses"],
              [CalendarDays, d.deadlines.length, "Upcoming tasks"],
              [Timer, d.quizzes.length, "Pending quizzes"],
            ];
        return (
          <>
            <div className="hero">
              <div>
                <strong>
                  {admin ? "INSTRUCTOR WORKSPACE" : "STUDENT WORKSPACE"}
                </strong>
                <h1>Welcome, {user.name.split(" ")[0]}!</h1>
                <p>
                  {admin
                    ? "Manage your classes and review student work."
                    : "Keep track of your coursework and upcoming deadlines."}
                </p>
                <Link to={base + "/courses"}>
                  {admin ? "Manage courses" : "View courses"} →
                </Link>
              </div>
              <img src="/study.svg" alt="" />
            </div>
            <div className="stats">
              {stats.map(([Icon, n, title]) => (
                <section className="card actions" key={title}>
                  <span className="badge">
                    <Icon size={22} />
                  </span>
                  <div>
                    <p>{title}</p>
                    <h2>{n}</h2>
                  </div>
                </section>
              ))}
            </div>
            <div className="columns">
              <div className="stack">
                <section className="card">
                  <div className="row">
                    <h3>My courses</h3>
                    <Link to={base + "/courses"}>View all</Link>
                  </div>
                  {!d.courses.length && (
                    <Empty>
                      {admin
                        ? "Create your first course"
                        : "Join a course to get started"}
                    </Empty>
                  )}
                  {d.courses.map((c, i) => (
                    <Link
                      className="item course-entry"
                      to={base + "/courses/" + c._id}
                      key={c._id}
                    >
                      <span className="course-icon" aria-hidden="true">
                        <BookOpen size={19} strokeWidth={1.9} />
                      </span>
                      <div className="course-entry-copy">
                        <span className="course-title">{c.title}</span>
                        {admin && <p>{c.total} {c.total === 1 ? "student" : "students"}</p>}
                      </div>
                      <ChevronRight className="course-entry-arrow" size={17} />
                    </Link>
                  ))}
                </section>
                {!admin && (
                  <section className="card">
                    <h3>Recent feedback</h3>
                    {!d.feedback.length && <Empty>No feedback yet</Empty>}
                    {d.feedback.map((s) => (
                      <Link
                        className="item"
                        key={s._id}
                        to={base + "/assignments/" + s.assignment?._id}
                      >
                        <div>
                          {s.assignment?.title} · {s.marks ?? "—"}
                          <p>{s.feedback}</p>
                        </div>
                      </Link>
                    ))}
                  </section>
                )}
              </div>
              <div className="stack">
                <section className="card">
                  <h3>Upcoming deadlines</h3>
                  {!d.deadlines.length && <Empty>No upcoming deadlines</Empty>}
                  {d.deadlines.map((a) => (
                    <Link
                      className="item"
                      key={a._id}
                      to={
                        base +
                        "/assignments/" +
                        a._id +
                        (admin ? "/submissions" : "")
                      }
                    >
                      <NotebookPen size={19} />
                      <div>
                        {a.title}
                        <p>{date(a.dueAt)}</p>
                      </div>
                    </Link>
                  ))}
                </section>
                {!admin && (
                  <section className="card">
                    <h3>Pending quizzes</h3>
                    {!d.quizzes.length && <Empty>No quizzes due</Empty>}
                    {d.quizzes.map((q) => (
                      <Link
                        className="item"
                        key={q._id}
                        to={base + "/quizzes/" + q._id}
                      >
                        <Timer size={19} />
                        <div>
                          {q.title}
                          <p>Closes {date(q.endAt)}</p>
                        </div>
                      </Link>
                    ))}
                  </section>
                )}
              </div>
            </div>
          </>
        );
      }}
    </Data>
  );
}
