import React, { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { cache, session, restore } from "./api";
import Auth from "./pages/Auth";
import Shell from "./pages/Layout";
import "@fontsource-variable/inter";
import "./style.css";
function App() {
  const user = useSyncExternalStore(session.subscribe, session.get),
    { pathname, hash } = useLocation();
  if (user === undefined) return <div className="skeleton" />;
  if (!user)
    return ["/login", "/register", "/forgot-password"].includes(pathname) ? (
      <Auth key={pathname + hash} />
    ) : (
      <Navigate replace to="/login" />
    );
  const base = user.role === "admin" ? "/admin" : "/app";
  return pathname === base || pathname.startsWith(base + "/") ? (
    <Shell user={user} base={base} />
  ) : (
    <Navigate replace to={base} />
  );
}
restore();
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <App />
      <Toaster />
    </BrowserRouter>
  </QueryClientProvider>,
);
