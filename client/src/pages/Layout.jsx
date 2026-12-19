import React, { lazy, Suspense } from "react";
import { Routes, Route, NavLink, Navigate } from "react-router-dom";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  Settings,
  LogOut,
  UserRound,
} from "lucide-react";
import { act, accept, send } from "../api";
import { Brand } from "./Auth";
import Home from "./Home";
import "./portal.css";
const load = (file, name) =>
  lazy(() => file().then((mod) => ({ default: mod[name] })));
const courses = () => import("./Courses"),
  work = () => import("./Work");
const Courses = load(courses, "Courses"),
  Course = load(courses, "Course"),
  Work = load(work, "Work"),
  Profile = load(work, "Profile"),
  Students = load(work, "Students"),
  Progress = load(work, "Progress"),
  Quiz = lazy(() => import("./Quiz"));
export default function Layout({ user, base }) {
  const admin = user.role === "admin",
    props = { admin, base, user };
  const nav = [
    ["", LayoutDashboard, admin ? "Overview" : "Dashboard"],
    ["/courses", BookOpen, "Courses"],
    ...(admin
      ? [
          ["/students", Users, "Students"],
          ["/settings", Settings, "Settings"],
        ]
      : [["/profile", UserRound, "Profile"]]),
  ];
  return (
    <div className="portal">
      <aside>
        <Brand />
        <small>{admin ? "Instructor" : "Student"} portal</small>
        <nav>
          {nav.map(([path, Icon, label]) => (
            <NavLink key={path} to={base + path} end={!path}>
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          className="logout"
          aria-label="Sign out"
          onClick={() =>
            act(async () => {
              await send("post", "/auth/logout");
              accept(null);
            }, null)
          }
        >
          <LogOut size={18} />
          <span>Sign out</span>
        </button>
      </aside>
      <main>
        <header className="bar row">
          <span>
            {new Intl.DateTimeFormat("en", {
              weekday: "long",
              month: "long",
              day: "numeric",
            }).format(new Date())}
          </span>
          <NavLink
            to={base + (admin ? "/settings" : "/profile")}
            className="actions"
          >
            <span className="avatar">{user.name[0].toUpperCase()}</span>
            {user.name}
          </NavLink>
        </header>
        <div className="workspace stack">
          <Suspense fallback={<div className="skeleton" />}>
            <Routes>
              <Route path={base} element={<Home {...props} />} />
              <Route
                path={base + "/courses"}
                element={<Courses {...props} />}
              />
              <Route
                path={base + "/courses/:id"}
                element={<Course {...props} />}
              />
              <Route
                path={base + "/assignments/:id" + (admin ? "/submissions" : "")}
                element={<Work {...props} />}
              />
              <Route
                path={base + "/quizzes/:id" + (admin ? "/builder" : "")}
                element={<Quiz {...props} />}
              />
              {admin && (
                <>
                  <Route
                    path="/admin/quizzes/:id/results"
                    element={<Quiz {...props} results />}
                  />
                  <Route path="/admin/students" element={<Students />} />
                  <Route path="/admin/students/:id" element={<Progress />} />
                </>
              )}
              <Route
                path={base + (admin ? "/settings" : "/profile")}
                element={<Profile user={user} />}
              />
              <Route path="*" element={<Navigate replace to={base} />} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  );
}
