import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import {
  Link,
  NavLink,
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";

import { LogOut } from "lucide-react";

import { api } from "./api/client";

import {
  Brand,
  message,
  useAction,
} from "./ui";

import { Student, Group } from "./Student";
import { Admin, Report } from "./Admin";

const Auth = createContext(null);

function SignIn({ register = false }) {
  const { setUser, notice } = useContext(Auth);

  const { run, error, busy } = useAction();

  const navigate = useNavigate();

  function submit(e) {
    e.preventDefault();

    const data = Object.fromEntries(
      new FormData(e.currentTarget)
    );

    run(async () => {
      if (register) {
        await api.post("/auth/register", data);

        navigate("/login?created=1", {
          replace: true,
        });
      } else {
        const res = await api.post("/auth/login", data);

        setUser(res.data.user);
      }
    });
  }

  return (
    <main className="auth">
      <aside>
        <Brand />

        <h1>
          Coursework,
          <br />
          in sync.
        </h1>

        <p>
          Share assignments, form groups and track
          every confirmation.
        </p>
      </aside>

      <form onSubmit={submit}>
        <h1>
          {register ? "Join your class" : "Welcome back"}
        </h1>

        <p>
          {register
            ? "Create a student account."
            : "Sign in as a student or professor."}
        </p>

        {!register &&
          location.search === "?created=1" && (
            <p role="status">
              Account created. Please sign in.
            </p>
          )}

        {notice && <p role="status">{notice}</p>}

        {register && (
          <label>
            Full name

            <input
              required
              name="name"
              minLength={2}
              maxLength={100}
            />
          </label>
        )}

        <label>
          Email

          <input
            required
            type="email"
            name="email"
            autoComplete="email"
          />
        </label>

        <label>
          Password

          <input
            required
            name="password"
            type="password"
            minLength={12}
            autoComplete={
              register
                ? "new-password"
                : "current-password"
            }
          />
        </label>

        {register && (
          <small>
            At least 12 characters, up to 72 UTF-8 bytes.
          </small>
        )}

        {error && <p role="alert">{error}</p>}

        <button disabled={busy}>
          {busy
            ? "Please wait…"
            : register
              ? "Create account"
              : "Sign in"}
        </button>

        <Link to={register ? "/login" : "/register"}>
          {register
            ? "Back to sign in"
            : "Create a student account"}
        </Link>
      </form>
    </main>
  );
}

function Workspace() {
  const { user, setUser } = useContext(Auth);

  const { run, busy, error } = useAction();

  const admin = user.role === "ADMIN";

  const home = admin ? "/admin" : "/student";

  return (
    <>
      <header>
        <div className="wrap row">
          <Brand />

          <nav className="actions">
            <NavLink to={home} end>
              Assignments
            </NavLink>

            {!admin && (
              <NavLink to="/student/group">
                My group
              </NavLink>
            )}
          </nav>

          <div className="actions">
            <span className="hidden sm:block">
              {user.name}
            </span>

            <button
              className="light"
              disabled={busy}
              aria-label="Sign out"
              onClick={() =>
                run(async () => {
                  await api.post("/auth/logout");
                  setUser(null);
                })
              }
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>

      <main className="wrap grid gap-5 py-8">
        {error && <p role="alert">{error}</p>}

        <Routes>
          {admin ? (
            <>
              <Route
                path="/admin"
                element={<Admin />}
              />

              <Route
                path="/admin/assignments/:id"
                element={<Report />}
              />
            </>
          ) : (
            <>
              <Route
                path="/student"
                element={<Student />}
              />

              <Route
                path="/student/group"
                element={<Group />}
              />
            </>
          )}

          <Route
            path="*"
            element={<Navigate replace to={home} />}
          />
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const interceptor = api.interceptors.response.use(
      response => response,

      e => {
        if (
          e.response?.status === 401 &&
          !["/auth/login", "/auth/me"].includes(
            e.config?.url
          )
        ) {
          setNotice(
            "Session expired. Please sign in again."
          );

          setUser(null);
        }

        return Promise.reject(e);
      }
    );

    api.get("/auth/me", {
      signal: controller.signal,
    })
      .then(response => {
        if (!controller.signal.aborted) {
          setUser(response.data.user);
        }
      })
      .catch(e => {
        if (controller.signal.aborted) return;

        if (e.response?.status === 401) {
          setUser(null);
        } else {
          setFailure(message(e));
        }
      });

    return () => {
      controller.abort();

      api.interceptors.response.eject(interceptor);
    };
  }, []);

  useEffect(() => {
    if (user) setNotice("");
  }, [user]);

  if (failure) {
    return (
      <section>
        <p role="alert">{failure}</p>

        <button onClick={() => location.reload()}>
          Retry
        </button>
      </section>
    );
  }

  if (user === undefined) {
    return <p role="status">Restoring session…</p>;
  }

  return (
    <Auth.Provider value={{ user, setUser, notice }}>
      {user ? (
        <Workspace />
      ) : (
        <Routes>
          <Route
            path="/login"
            element={<SignIn key="login" />}
          />

          <Route
            path="/register"
            element={
              <SignIn key="register" register />
            }
          />

          <Route
            path="*"
            element={
              <Navigate replace to="/login" />
            }
          />
        </Routes>
      )}
    </Auth.Provider>
  );
}