import React, { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { Plus, X, UploadCloud, Download, Search, Inbox } from "lucide-react";
import { format } from "date-fns";
import { send, act, useData } from "../api";
export const date = (d) =>
  d ? format(new Date(d), "MMM d, yyyy · h:mm a") : "—";
export function Data({ path, children }) {
  const { data, isLoading, error } = useData(path);
  return isLoading ? (
    <div className="skeleton" />
  ) : error ? (
    <p role="alert">{error.message}</p>
  ) : (
    children(data)
  );
}
export function Empty({ children = "Nothing here yet" }) {
  return (
    <section className="empty">
      <Inbox />
      {children}
    </section>
  );
}
export function List({
  path,
  children,
  placeholder = "Search",
  sort = "-createdAt",
  toolbar,
}) {
  const [page, set] = useState(1),
    [q, query] = useState(""),
    timer = useRef();
  return (
    <>
      <div className="row tools">
        <label className="search">
          <Search size={17} />
          <input
            type="search"
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(e) => {
              const value = e.target.value;
              clearTimeout(timer.current);
              timer.current = setTimeout(() => {
                query(value);
                set(1);
              }, 300);
            }}
          />
        </label>
        {toolbar}
      </div>
      <Data
        path={
          path +
          (path.includes("?") ? "&" : "?") +
          new URLSearchParams({ page, q, sort, limit: 20 })
        }
      >
        {(items) => (
          <>
            {items.length ? (
              children(items)
            ) : (
              <Empty>{q ? "No results found" : "Nothing here yet"}</Empty>
            )}
            {(page > 1 || items.length >= 20) && (
              <div className="row tools">
                <button disabled={page === 1} onClick={() => set(page - 1)}>
                  Previous
                </button>
                {page}
                <button
                  disabled={
                    items.length < (path.endsWith("gradebook") ? 21 : 20)
                  }
                  onClick={() => set(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </Data>
    </>
  );
}
export function Modal({ label, children, primary = false }) {
  const dialog = useRef(),
    [show, set] = useState(false);
  return (
    <>
      <button
        className={primary ? "primary" : ""}
        onClick={() => {
          set(true);
          dialog.current.showModal();
        }}
      >
        {primary && <Plus size={17} />}
        {label}
      </button>
      <dialog ref={dialog} onClose={() => set(false)}>
        <header className="row">
          <h2>{label}</h2>
          <button
            className="icon"
            aria-label="Close"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </header>
        {show && children(() => dialog.current.close())}
      </dialog>
    </>
  );
}
function Upload({ files, set, hint }) {
  return (
    <label
      className="drop"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        set([...e.dataTransfer.files]);
      }}
    >
      <UploadCloud />
      Drop files or browse
      <small>
        {hint || "Up to 3 documents, archives, code or images · 10 MB each"}
      </small>
      <input
        className="sr-only"
        type="file"
        multiple
        onChange={(e) => set([...e.target.files])}
      />
      {files.map((f, i) => (
        <span key={i}>{f.name}</span>
      ))}
    </label>
  );
}
export function Form({
  fields,
  initial = {},
  url,
  method = "post",
  onDone,
  transform,
  button = "Save",
  upload = false,
  hint,
  submit,
}) {
  const [busy, set] = useState(false),
    [files, pick] = useState([]),
    [pct, progress] = useState(0);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        set(true);
        await act(async () => {
          let data = {};
          for (const [key, , type, , optional] of fields) {
            const value = form.get(key);
            if (type === "checkbox") data[key] = !!value;
            else if (value !== "" || !optional)
              data[key] =
                type === "number"
                  ? Number(value)
                  : type === "datetime-local" || type === "date"
                    ? new Date(value).toISOString()
                    : value;
          }
          if (transform) data = transform(data);
          if (upload) {
            const body = new FormData();
            for (const [k, v] of Object.entries(data))
              body.append(k, typeof v === "object" ? JSON.stringify(v) : v);
            files.forEach((f) => body.append("files[]", f));
            data = body;
          }
          const result = submit
            ? await submit(data)
            : await send(method, url, data, {
                onUploadProgress: (e) =>
                  progress(Math.round((e.progress || 0) * 100)),
              });
          onDone?.(result);
        });
        set(false);
      }}
    >
      {fields.map(([key, label, type = "text", def, optional = false, min]) => {
        let value = initial[key] ?? def ?? "";
        if (value && type === "datetime-local")
          value = format(new Date(value), "yyyy-MM-dd'T'HH:mm");
        if (value && type === "date")
          value = new Date(value).toISOString().slice(0, 10);
        const props = { name: key, required: !optional, defaultValue: value };
        return type === "checkbox" ? (
          <label key={key} className="actions">
            <input name={key} type="checkbox" defaultChecked={!!value} />
            {label}
          </label>
        ) : (
          <label key={key}>
            {label}
            {Array.isArray(type) ? (
              <select {...props}>
                {type.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : type === "area" ? (
              <textarea {...props} rows={4} />
            ) : (
              <input
                {...props}
                type={type}
                min={min}
                step={type === "number" ? "any" : undefined}
              />
            )}
          </label>
        );
      })}
      {upload && <Upload files={files} set={pick} hint={hint} />}
      {busy && upload && <progress value={pct} max={100} />}
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : button}
      </button>
    </form>
  );
}
export function Edit({ label, primary, ...props }) {
  return (
    <Modal label={label} primary={primary}>
      {(close) => (
        <Form
          {...props}
          onDone={(r) => {
            props.onDone?.(r);
            close();
          }}
        />
      )}
    </Modal>
  );
}
export function Action({
  url,
  method = "patch",
  body,
  ask,
  className,
  onDone,
  children,
}) {
  return (
    <button
      className={className}
      onClick={async () => {
        if (!ask || confirm(ask)) {
          const result = await act(() => send(method, url, body));
          if (result) onDone?.(result);
        }
      }}
    >
      {children}
    </button>
  );
}
export function Files({ path, files }) {
  return files?.map((f) => (
    <button
      className="download"
      key={f._id}
      onClick={() =>
        act(
          async () =>
            location.assign(
              (await send("get", path + "/files/" + f._id + "/url")).url,
            ),
          null,
        )
      }
    >
      <Download size={16} />
      {f.originalName}
    </button>
  ));
}
export function Back({ base, id }) {
  return <Link to={base + "/courses/" + id}>← Back to course</Link>;
}
