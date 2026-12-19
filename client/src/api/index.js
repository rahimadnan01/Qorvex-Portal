import axios from "axios";
import { QueryClient, useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000 } },
});
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api/v1",
  withCredentials: true,
});
let token, pending, user;
const listeners = new Set();
export const session = {
  get: () => user,
  subscribe: (f) => {
    listeners.add(f);
    return () => listeners.delete(f);
  },
};
export function accept(data) {
  if (data?.user?._id !== user?._id) cache.clear();
  token = data?.accessToken;
  user = data?.user || null;
  listeners.forEach((f) => f());
}
export function restore() {
  if (!pending) {
    const run = () =>
      api
        .post("/auth/refresh")
        .then((r) => accept(r.data.data))
        .catch(() => accept(null));
    pending = (
      navigator.locks ? navigator.locks.request("orbit-refresh", run) : run()
    ).finally(() => (pending = null));
  }
  return pending;
}
api.interceptors.request.use((c) => {
  if (token) c.headers.Authorization = "Bearer " + token;
  return c;
});
api.interceptors.response.use(
  (r) => r,
  async (e) => {
    const c = e.config;
    if (
      e.response?.status === 401 &&
      !c.retry &&
      !["/auth/login", "/auth/register", "/auth/refresh"].includes(c.url)
    ) {
      c.retry = true;
      if (c.headers.Authorization === "Bearer " + token) await restore();
      if (token) return api(c);
    }
    throw Error(e.response?.data?.error?.message || e.message);
  },
);
export async function send(method, url, data, config = {}) {
  return (await api({ method, url, data, ...config })).data.data;
}
export function useData(path, opts = {}) {
  return useQuery({
    queryKey: [path],
    queryFn: () => send("get", path),
    enabled: !!path,
    ...opts,
  });
}
export async function act(fn, msg = "Saved") {
  try {
    const result = await fn();
    cache.invalidateQueries();
    if (msg) toast.success(msg, { id: "success" });
    return result ?? true;
  } catch (e) {
    toast.error(e.message);
    return false;
  }
}
export async function csv(url) {
  const { data } = await api.get(url, { responseType: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = "scores.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
