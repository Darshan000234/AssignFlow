import { useEffect, useRef, useState } from "react";
import { Layers, RotateCw } from "lucide-react";
import { api } from "./api/client";

export const date = value =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export function message(e) {
  return (
    e.response?.data?.error?.message ||
    (e.isAxiosError
      ? "Could not verify the result. Refresh before retrying."
      : e.message)
  );
}

export function useAction() {
  const lock = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(fn) {
    if (lock.current) return;

    lock.current = true;

    setBusy(true);
    setError("");

    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, error, run };
}

export function Load({ paths, children }) {
  const [version, setVersion] = useState(0);
  const [state, set] = useState({});

  const key = paths.join("|") + "#" + version;

  const reload = () => setVersion(v => v + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    Promise.all(paths.map(path => api.get(path, { signal })))
      .then(responses => {
        if (!signal.aborted) {
          set({
            key,
            data: Object.assign(
              {},
              ...responses.map(response => response.data)
            ),
          });
        }
      })
      .catch(e => {
        if (!signal.aborted) {
          set({ key, error: message(e) });
        }
      });

    return () => controller.abort();
  }, [key]);

  if (state.key !== key) {
    return <p role="status">Loading…</p>;
  }

  if (state.error) {
    return (
      <section>
        <p role="alert">{state.error}</p>
        <button onClick={reload}>Try again</button>
      </section>
    );
  }

  return children(state.data, reload);
}

export function Brand() {
  return (
    <strong className="flex items-center gap-2 text-xl tracking-tight">
      <Layers className="text-teal-500" />
      AssignFlow
    </strong>
  );
}

export function Title({ label, reload, children }) {
  return (
    <div className="row">
      <h1>{label}</h1>

      <div className="actions">
        <button
          className="light"
          aria-label="Refresh"
          onClick={reload}
        >
          <RotateCw size={16} />
        </button>

        {children}
      </div>
    </div>
  );
}

export function Stats({ items }) {
  return (
    <div className="stats">
      {Object.entries(items).map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}

export function Badge({ value }) {
  return (
    <span className={"badge " + value}>
      {value.toLowerCase()}
    </span>
  );
}

export function Bar({ value }) {
  if (value == null) {
    return <small>No assignments yet</small>;
  }

  return (
    <div className="flex items-center gap-3">
      <progress
        aria-label="Completion"
        value={value}
        max="100"
      />

      <b className="shrink-0">{value}%</b>
    </div>
  );
}

export function Modal({
  title,
  close,
  busy,
  children,
}) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;

    el.showModal();

    return () => el.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={e => {
        e.preventDefault();

        if (!busy) close();
      }}
    >
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}