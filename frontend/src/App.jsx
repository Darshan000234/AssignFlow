import { useEffect, useState } from "react";
import { api } from "./api/client.js";

const messages = {
  checking: "Checking connections…",
  ready: "API and database connected",
  database: "API connected. Check PostgreSQL and DATABASE_URL.",
  offline: "Cannot reach the API. Check the Express server and Vite proxy.",
};

export default function App() {
  const [status, setStatus] = useState("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/health", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setStatus(data.api === "up" && data.database === "up" ? "ready" : "offline");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setStatus(error.response?.data?.database === "down" ? "database" : "offline");
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="grid min-h-screen place-items-center px-5">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-widest text-teal-700">Development setup</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">AssignFlow</h1>
        <p role="status" className="my-5 flex items-center gap-3 text-sm text-slate-700">
          <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${status === "ready" ? "bg-teal-600" : "bg-amber-500"}`} />
          {messages[status]}
        </p>
        <button
          type="button"
          disabled={status === "checking"}
          onClick={() => { setStatus("checking"); setAttempt((n) => n + 1); }}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
        >
          Check again
        </button>
      </section>
    </main>
  );
}
