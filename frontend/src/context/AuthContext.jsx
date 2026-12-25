import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api } from "../api/client";
import { extractErrorMessage } from "../utils/format";
import { Brand, Button, Alert, Spinner } from "../components/ui";

const AuthContext = createContext(null);

function normalizeSession(payload) {
  const user = payload?.user ?? null;
  if (!user) {
    return { user: null, roleLabel: "", redirectTo: "/login" };
  }
  const isProfessor = user.role === "ADMIN";
  return {
    user,
    roleLabel: payload.roleLabel || (isProfessor ? "Professor" : "Student"),
    redirectTo: payload.redirectTo || (isProfessor ? "/admin" : "/student"),
  };
}

export function AuthProvider({ children }) {
  const [session, setSessionState] = useState(undefined);
  const [notice, setNotice] = useState("");
  const [bootError, setBootError] = useState("");

  const applySession = useCallback((payload) => {
    setSessionState(normalizeSession(payload));
    setNotice("");
    setBootError("");
  }, []);

  const clearSession = useCallback((message = "") => {
    setSessionState({ user: null, roleLabel: "", redirectTo: "/login" });
    if (message) setNotice(message);
  }, []);

  const logout = useCallback(async () => {
    await api.post("/auth/logout");
    setSessionState({ user: null, roleLabel: "", redirectTo: "/login" });
    setNotice("");
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    const interceptor = api.interceptors.response.use(
      (response) => response,
      (error) => {
        const url = error.config?.url || "";
        if (
          error.response?.status === 401 &&
          !["/auth/login", "/auth/register", "/auth/me"].includes(url)
        ) {
          setNotice("Your session expired. Please sign in again.");
          setSessionState({ user: null, roleLabel: "", redirectTo: "/login" });
        }
        return Promise.reject(error);
      }
    );

    api
      .get("/auth/me", { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setSessionState(normalizeSession(res.data));
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err.response?.status === 401) {
          setSessionState({ user: null, roleLabel: "", redirectTo: "/login" });
        } else {
          setBootError(extractErrorMessage(err));
        }
      });

    return () => {
      controller.abort();
      api.interceptors.response.eject(interceptor);
    };
  }, []);

  if (bootError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-line bg-surface p-6 shadow-xs">
          <Brand />
          <Alert variant="error">{bootError}</Alert>
          <Button onClick={() => window.location.reload()}>Retry connection</Button>
        </div>
      </main>
    );
  }

  if (session === undefined) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas px-6">
        <div
          className="flex flex-col items-center gap-4 text-center"
          role="status"
          aria-live="polite"
        >
          <Brand size="lg" />
          <Spinner size={28} className="text-brand" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-ink">
              Preparing your workspace
            </h1>
            <p className="max-w-xs text-sm leading-6 text-muted">
              Free-tier servers can take 30–60 seconds to wake up after inactivity.
              Please wait while we connect.
            </p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user: session.user,
        roleLabel: session.roleLabel,
        redirectTo: session.redirectTo,
        notice,
        setNotice,
        applySession,
        clearSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}