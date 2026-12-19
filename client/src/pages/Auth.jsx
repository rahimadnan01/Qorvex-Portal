import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Mail,
  LockKeyhole,
  UserRound,
  Eye,
  EyeOff,
  Orbit,
} from "lucide-react";
import { accept, send, act } from "../api";
export function Brand() {
  return (
    <div className="brand">
      <Orbit size={32} strokeWidth={2.5} />
      Orbit
    </div>
  );
}
export default function Auth() {
  const { pathname, hash } = useLocation(),
    nav = useNavigate();
  const reg = pathname === "/register",
    forgot = pathname === "/forgot-password",
    reset = forgot && !!hash;
  const [visible, toggle] = React.useState(false);
  const fields = {
    ...(reg && {
      name: z.string().trim().min(2, "Enter your full name").max(80),
    }),
    ...(!reset && {
      email: z.string().trim().email("Enter a valid email address"),
    }),
    ...((!forgot || reset) && {
      password:
        reg || reset
          ? z
              .string()
              .min(8, "Use at least 8 characters")
              .regex(/^(?=.*[A-Za-z])(?=.*\d)/, "Include a letter and a number")
          : z.string().min(1, "Enter your password"),
    }),
  };
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(z.object(fields)) });
  async function submit(data) {
    if (forgot) {
      if (
        await act(
          () =>
            send(
              "post",
              reset ? "/auth/reset" : "/auth/forgot",
              reset ? { ...data, token: hash.slice(1) } : data,
            ),
          reset
            ? "Password updated"
            : "Check your inbox if your account exists",
        )
      )
        nav("/login");
      return;
    }
    await act(
      async () =>
        accept(
          await send("post", reg ? "/auth/register" : "/auth/login", data),
        ),
      null,
    );
  }
  return (
    <main className="auth">
      <section className="art">
        <Brand />
        <img src="/study.svg" alt="" />
        <div>
          <h2>Learning in orbit.</h2>
          <p>
            Your courses, assignments, and quizzes
            <br />
            together in one place.
          </p>
        </div>
      </section>
      <section className="entry">
        <form onSubmit={handleSubmit(submit)} noValidate>
          <Brand />
          <h1>
            {reg
              ? "Create your account"
              : reset
                ? "New password"
                : forgot
                  ? "Forgot password?"
                  : "Welcome back"}
          </h1>
          <p>
            {reg
              ? "Sign up to join your first course."
              : forgot
                ? reset
                  ? "Choose a new password."
                  : "Enter your email to get a reset link."
                : "Sign in to your student portal."}
          </p>
          {Object.keys(fields).map((k) => {
            const Icon = {
              email: Mail,
              name: UserRound,
              password: LockKeyhole,
            }[k];
            return (
              <div key={k} className="field">
                <div className="row">
                  <label htmlFor={k}>
                    {
                      {
                        name: "Full name",
                        email: "Email address",
                        password: "Password",
                      }[k]
                    }
                  </label>
                  {k === "password" && !reg && !forgot && (
                    <Link to="/forgot-password">Forgot password?</Link>
                  )}
                </div>
                <div className="input">
                  <Icon size={18} />
                  <input
                    {...register(k)}
                    id={k}
                    type={
                      k === "password" && !visible
                        ? "password"
                        : k === "email"
                          ? "email"
                          : "text"
                    }
                    autoComplete={
                      k !== "password"
                        ? k
                        : reg || reset
                          ? "new-password"
                          : "current-password"
                    }
                    placeholder={
                      {
                        email: "you@example.com",
                        name: "Your name",
                        password:
                          reg || reset
                            ? "8+ characters, a letter and a number"
                            : "Enter your password",
                      }[k]
                    }
                  />
                  {k === "password" && (
                    <button
                      type="button"
                      className="icon"
                      aria-label={visible ? "Hide password" : "Show password"}
                      onClick={() => toggle(!visible)}
                    >
                      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  )}
                </div>
                {errors[k] && <small role="alert">{errors[k].message}</small>}
              </div>
            );
          })}
          <button disabled={isSubmitting} className="primary">
            {isSubmitting
              ? "Please wait…"
              : reg
                ? "Create account"
                : reset
                  ? "Save password"
                  : forgot
                    ? "Send reset link"
                    : "Sign in"}
            <ArrowRight size={18} />
          </button>
          <footer>
            {reg ? "Already have an account? " : forgot ? "" : "New to Orbit? "}
            <Link to={reg || forgot ? "/login" : "/register"}>
              {forgot
                ? "Back to sign in"
                : reg
                  ? "Sign in"
                  : "Create an account"}
            </Link>
          </footer>
        </form>
      </section>
    </main>
  );
}
