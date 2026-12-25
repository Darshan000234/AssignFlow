import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  ChartColumn,
  Check,
  Circle,
  Eye,
  EyeOff,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useAction } from "../hooks/useAction";
import {
  Alert,
  Brand,
  Button,
  Field,
  inputClass,
} from "../components/ui";
import { cn, utf8ByteLength } from "../utils/format";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const HIGHLIGHTS = [
  {
    Icon: BookOpen,
    title: "Organized by course",
    text: "Join with a single code and track every course deadline in one workspace.",
  },
  {
    Icon: Users,
    title: "Course-scoped groups",
    text: "Form different teams per course with leader-verified acknowledgments.",
  },
  {
    Icon: ChartColumn,
    title: "Live submission analytics",
    text: "Real completion progress, status filters, and late-joiner transparency.",
  },
];

function Requirement({ met, children }) {
  return (
    <li
      className={cn(
        "flex items-center gap-2 text-xs transition-colors",
        met ? "text-success-ink" : "text-muted"
      )}
    >
      {met ? (
        <Check
          size={13}
          strokeWidth={2.5}
          className="animate-pop shrink-0 text-success"
          aria-hidden="true"
        />
      ) : (
        <Circle
          size={11}
          className="shrink-0 text-slate-300"
          aria-hidden="true"
        />
      )}
      <span>{children}</span>
    </li>
  );
}

export function AuthPage({ mode = "login" }) {
  const isRegister = mode === "register";
  const { applySession, notice } = useAuth();
  const { run, busy, error, clearError } = useAction();
  const navigate = useNavigate();
  const location = useLocation();

  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const passwordBytes = useMemo(
    () => utf8ByteLength(values.password),
    [values.password]
  );
  const minLengthMet = values.password.length >= 12;
  const maxBytesMet = values.password.length > 0 && passwordBytes <= 72;

  function validate(current) {
    const errors = {};
    const trimmedName = current.name.trim();
    const trimmedEmail = current.email.trim();

    if (isRegister) {
      if (trimmedName.length < 2) {
        errors.name = "Enter your full name (at least 2 characters).";
      } else if (trimmedName.length > 100) {
        errors.name = "Name cannot exceed 100 characters.";
      }
    }

    if (!trimmedEmail) {
      errors.email = "Enter your email address.";
    } else if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (!current.password) {
      errors.password = "Enter your password.";
    } else if (isRegister && current.password.length < 12) {
      errors.password = "Password must be at least 12 characters.";
    } else if (utf8ByteLength(current.password) > 72) {
      errors.password = "Password cannot exceed 72 UTF-8 bytes.";
    }

    if (isRegister) {
      if (!current.confirmPassword) {
        errors.confirmPassword = "Confirm your password.";
      } else if (current.confirmPassword !== current.password) {
        errors.confirmPassword = "Passwords do not match.";
      }
    }

    return errors;
  }

  function updateField(name, value) {
    const next = { ...values, [name]: value };
    setValues(next);
    if (error) clearError();
    if (touched[name]) {
      setFieldErrors(validate(next));
    }
  }

  function handleBlur(name) {
    setTouched((prev) => ({ ...prev, [name]: true }));
    setFieldErrors(validate(values));
  }

  function handleSubmit(e) {
    e.preventDefault();
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
    });

    const validation = validate(values);
    setFieldErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }

    run(async () => {
      if (isRegister) {
        const res = await api.post("/auth/register", {
          name: values.name.trim(),
          email: values.email.trim(),
          password: values.password,
        });
        applySession(res.data);
        navigate(res.data.redirectTo || "/student", { replace: true });
      } else {
        const res = await api.post("/auth/login", {
          email: values.email.trim(),
          password: values.password,
        });
        applySession(res.data);
        navigate(
          res.data.redirectTo ||
            (res.data.user?.role === "ADMIN" ? "/admin" : "/student"),
          { replace: true }
        );
      }
    });
  }

  const createdNotice =
    !isRegister && new URLSearchParams(location.search).get("created") === "1";

  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* Desktop editorial panel — solid dark surface, crisp indigo accents */}
      <aside className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex">
        <div>
          <span className="inline-flex items-center gap-2.5 select-none">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-white">
              <BookOpen size={18} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-white">
              AssignFlow
            </span>
          </span>
        </div>

        <div className="max-w-md space-y-8">
          <div className="space-y-3">
            <p className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-medium text-indigo-200">
              Academic Submission Workspace
            </p>
            <p className="text-4xl font-bold leading-tight tracking-tight text-white">
              Coursework, groups, and confirmations — in sync.
            </p>
            <p className="text-sm leading-6 text-slate-300">
              A focused platform connecting students and professors from course
              enrollment through verified group acknowledgment.
            </p>
          </div>

          <ul className="space-y-4 border-t border-slate-800 pt-7">
            {HIGHLIGHTS.map(({ Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span
                  className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-indigo-300"
                  aria-hidden="true"
                >
                  <Icon size={16} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-300">
                    {text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-slate-400">
          Joineazy Round 2 · AssignFlow Academic SaaS
        </p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col items-center justify-center px-4 py-8 sm:px-6 lg:px-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center lg:hidden">
            <Brand size="lg" />
          </div>

          <div className="animate-fade-in rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-ink">
                {isRegister ? "Create student account" : "Welcome back"}
              </h1>
              <p className="text-sm text-muted">
                {isRegister
                  ? "Join AssignFlow to enroll in courses, form groups, and confirm submissions."
                  : "Sign in as a student or professor to continue."}
              </p>
            </div>

            <div className="space-y-3">
              {createdNotice && (
                <Alert variant="success">
                  Account created successfully. Please sign in to continue.
                </Alert>
              )}
              {notice && <Alert variant="info">{notice}</Alert>}
              {error && <Alert variant="error">{error}</Alert>}
            </div>

            <form
              onSubmit={handleSubmit}
              noValidate
              className={cn(
                "space-y-4",
                (createdNotice || notice || error) && "mt-5"
              )}
            >
              {isRegister && (
                <Field
                  label="Full name"
                  htmlFor="auth-name"
                  error={touched.name ? fieldErrors.name : ""}
                >
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="Asha Verma"
                    value={values.name}
                    onChange={(e) => updateField("name", e.target.value)}
                    onBlur={() => handleBlur("name")}
                    aria-invalid={Boolean(touched.name && fieldErrors.name)}
                    disabled={busy}
                    className={inputClass(Boolean(touched.name && fieldErrors.name))}
                  />
                </Field>
              )}

              <Field
                label="Email address"
                htmlFor="auth-email"
                error={touched.email ? fieldErrors.email : ""}
              >
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@university.edu"
                  value={values.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  onBlur={() => handleBlur("email")}
                  aria-invalid={Boolean(touched.email && fieldErrors.email)}
                  disabled={busy}
                  className={inputClass(Boolean(touched.email && fieldErrors.email))}
                />
              </Field>

              <Field
                label="Password"
                htmlFor="auth-password"
                error={touched.password ? fieldErrors.password : ""}
              >
                <div className="relative">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    placeholder={
                      isRegister ? "At least 12 characters" : "Enter your password"
                    }
                    value={values.password}
                    onChange={(e) => updateField("password", e.target.value)}
                    onBlur={() => handleBlur("password")}
                    aria-invalid={Boolean(
                      touched.password && fieldErrors.password
                    )}
                    disabled={busy}
                    className={cn(
                      inputClass(Boolean(touched.password && fieldErrors.password)),
                      "pr-11"
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-lg text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {isRegister && (
                  <ul
                    aria-label="Password requirements"
                    className="mt-2 space-y-1 rounded-lg border border-line bg-canvas px-3 py-2.5"
                  >
                    <Requirement met={minLengthMet}>
                      At least 12 characters ({values.password.length}/12)
                    </Requirement>
                    <Requirement met={maxBytesMet}>
                      No more than 72 UTF-8 bytes
                      {passwordBytes > 0 ? ` (${passwordBytes}/72 used)` : ""}
                    </Requirement>
                  </ul>
                )}
              </Field>

              {isRegister && (
                <Field
                  label="Confirm password"
                  htmlFor="auth-confirm-password"
                  error={
                    touched.confirmPassword ? fieldErrors.confirmPassword : ""
                  }
                >
                  <div className="relative">
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Re-enter your password"
                      value={values.confirmPassword}
                      onChange={(e) =>
                        updateField("confirmPassword", e.target.value)
                      }
                      onBlur={() => handleBlur("confirmPassword")}
                      aria-invalid={Boolean(
                        touched.confirmPassword && fieldErrors.confirmPassword
                      )}
                      disabled={busy}
                      className={cn(
                        inputClass(
                          Boolean(
                            touched.confirmPassword &&
                              fieldErrors.confirmPassword
                          )
                        ),
                        "pr-11"
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={
                        showConfirm
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-lg text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                    >
                      {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </Field>
              )}

              <Button
                type="submit"
                size="lg"
                loading={busy}
                className="min-h-11 w-full"
              >
                {busy
                  ? isRegister
                    ? "Creating account…"
                    : "Signing in…"
                  : isRegister
                    ? "Create student account"
                    : "Sign in"}
                {!busy && <ArrowRight size={16} aria-hidden="true" />}
              </Button>
            </form>

            <div className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
              {isRegister ? (
                <>
                  Already have an account?{" "}
                  <Link
                    to="/login"
                    className="font-semibold text-brand hover:text-brand-hover hover:underline"
                  >
                    Sign in
                  </Link>
                </>
              ) : (
                <>
                  New student?{" "}
                  <Link
                    to="/register"
                    className="font-semibold text-brand hover:text-brand-hover hover:underline"
                  >
                    Create a student account
                  </Link>
                </>
              )}
            </div>
          </div>

          <p className="text-center text-xs text-muted">
            {isRegister
              ? "Public registration creates student accounts only."
              : "Professor accounts are provisioned by your institution."}
          </p>
        </div>
      </main>
    </div>
  );
}