import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  Crown,
  Globe,
  Info,
  Layers,
  LoaderCircle,
  TriangleAlert,
  User,
  Users,
  X,
} from "lucide-react";
import { cn } from "../utils/format";

export function Brand({ size = "md" }) {
  const iconWrap = size === "lg" ? "h-10 w-10 rounded-xl" : "h-8 w-8 rounded-lg";
  const textClass = size === "lg" ? "text-xl" : "text-lg";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <span
        className={cn(
          "inline-flex items-center justify-center bg-brand text-white shadow-xs",
          iconWrap
        )}
        aria-hidden="true"
      >
        <Layers size={size === "lg" ? 21 : 17} strokeWidth={2.2} />
      </span>
      <span className={cn("font-bold tracking-tight text-ink", textClass)}>
        Assign<span className="text-brand">Flow</span>
      </span>
    </span>
  );
}

export function Spinner({ size = 16, className = "" }) {
  return (
    <LoaderCircle
      size={size}
      className={cn("shrink-0 animate-spin", className)}
      aria-hidden="true"
    />
  );
}

const BUTTON_VARIANTS = {
  primary:
    "bg-brand text-white hover:bg-brand-hover border border-transparent shadow-xs",
  secondary:
    "bg-surface text-ink border border-line hover:bg-slate-50 shadow-2xs",
  danger:
    "bg-danger text-white hover:bg-red-700 border border-transparent shadow-xs",
  dangerSoft:
    "bg-danger-soft text-danger-ink border border-red-200 hover:bg-red-100",
  ghost:
    "bg-transparent text-muted hover:text-ink hover:bg-slate-100 border border-transparent",
};

const BUTTON_SIZES = {
  sm: "min-h-9 px-3 py-1.5 text-xs gap-1.5 md:min-h-8",
  md: "px-4 py-2 text-sm gap-2",
  lg: "px-5 py-2.5 text-sm gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  className = "",
  type = "button",
  children,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center rounded-lg font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className
      )}
      {...props}
    >
      {loading && <Spinner size={size === "sm" ? 13 : 15} />}
      {children}
    </button>
  );
}

export function Card({ className = "", interactive = false, children, ...props }) {
  return (
    <div
      className={cn(
        "rounded-xl border border-line bg-surface p-5 shadow-2xs",
        interactive &&
          "transition-all duration-150 hover:border-brand-border hover:shadow-sm",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

const BADGE_MAP = {
  CONFIRMED: {
    label: "Confirmed",
    className: "bg-success-soft text-success-ink border-emerald-200",
    Icon: CircleCheck,
  },
  ACKNOWLEDGED: {
    label: "Acknowledged",
    className: "bg-success-soft text-success-ink border-emerald-200",
    Icon: CircleCheck,
  },
  COMPLETE: {
    label: "Complete",
    className: "bg-success-soft text-success-ink border-emerald-200",
    Icon: CircleCheck,
  },
  PENDING: {
    label: "Pending",
    className: "bg-warning-soft text-warning-ink border-amber-200",
    Icon: Clock,
  },
  PARTIAL: {
    label: "Partial",
    className: "bg-warning-soft text-warning-ink border-amber-200",
    Icon: Clock,
  },
  LATE: {
    label: "Late",
    className: "bg-warning-soft text-warning-ink border-amber-200",
    Icon: TriangleAlert,
  },
  OVERDUE: {
    label: "Overdue",
    className: "bg-danger-soft text-danger-ink border-red-200",
    Icon: CircleAlert,
  },
  INDIVIDUAL: {
    label: "Individual",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    Icon: User,
  },
  GROUP: {
    label: "Group",
    className: "bg-brand-soft text-brand border-brand-border",
    Icon: Users,
  },
  ALL: {
    label: "All students",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    Icon: Globe,
  },
  GROUPS: {
    label: "Selected groups",
    className: "bg-brand-soft text-brand border-brand-border",
    Icon: Users,
  },
  LEADER: {
    label: "Group Leader",
    className: "bg-brand-soft text-brand border-brand-border",
    Icon: Crown,
  },
  OWNER: {
    label: "Group Leader",
    className: "bg-brand-soft text-brand border-brand-border",
    Icon: Crown,
  },
  MEMBER: {
    label: "Member",
    className: "bg-slate-100 text-slate-600 border-slate-200",
    Icon: User,
  },
  LATE_JOINER: {
    label: "Joined after ack",
    className: "bg-warning-soft text-warning-ink border-amber-200",
    Icon: Info,
  },
};

export function StatusBadge({ value, label: customLabel, className = "" }) {
  const entry = BADGE_MAP[value] ?? {
    label: customLabel || String(value || "").toLowerCase(),
    className: "bg-slate-100 text-slate-700 border-slate-200",
    Icon: Info,
  };
  const { Icon } = entry;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        entry.className,
        className
      )}
    >
      <Icon size={12} strokeWidth={2.2} aria-hidden="true" />
      {customLabel || entry.label}
    </span>
  );
}

export function ProgressBar({
  value,
  label = "Completion",
  tone = "brand",
  showValue = true,
  className = "",
}) {
  if (value == null) {
    return (
      <p className={cn("text-xs text-muted", className)}>No assignments yet</p>
    );
  }

  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const fillClass =
    tone === "success"
      ? "bg-success"
      : tone === "warning"
        ? "bg-warning"
        : tone === "danger"
          ? "bg-danger"
          : clamped === 100
            ? "bg-success"
            : "bg-brand";

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-300 ease-out",
            fillClass
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showValue && (
        <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-ink">
          {clamped}%
        </span>
      )}
    </div>
  );
}

export function StackedProgressBar({
  confirmed = 0,
  late = 0,
  pending = 0,
  overdue = 0,
  className = "",
}) {
  const total = confirmed + late + pending + overdue;
  if (!total) {
    return <p className="text-xs text-muted">No submission slots yet</p>;
  }

  const pct = (count) => `${(count / total) * 100}%`;

  return (
    <div className={cn("space-y-2", className)}>
      <div
        className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100"
        role="img"
        aria-label={`${confirmed} on time, ${late} late, ${pending} pending, ${overdue} overdue`}
      >
        {confirmed > 0 && (
          <div
            className="h-full bg-success transition-all duration-300"
            style={{ width: pct(confirmed) }}
          />
        )}
        {late > 0 && (
          <div
            className="h-full bg-amber-500 transition-all duration-300"
            style={{ width: pct(late) }}
          />
        )}
        {pending > 0 && (
          <div
            className="h-full bg-slate-300 transition-all duration-300"
            style={{ width: pct(pending) }}
          />
        )}
        {overdue > 0 && (
          <div
            className="h-full bg-danger transition-all duration-300"
            style={{ width: pct(overdue) }}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted tabular-nums">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          {confirmed} on time
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
          {late} late
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
          {pending} pending
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
          {overdue} overdue
        </span>
      </div>
    </div>
  );
}

export function KpiGrid({ children, className = "" }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4",
        className
      )}
    >
      {children}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
}) {
  const toneWrap =
    tone === "brand"
      ? "bg-brand-soft text-brand"
      : tone === "success"
        ? "bg-success-soft text-success-ink"
        : tone === "warning"
          ? "bg-warning-soft text-warning-ink"
          : tone === "danger"
            ? "bg-danger-soft text-danger-ink"
            : "bg-slate-100 text-muted";

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{label}</p>
        {Icon && (
          <span
            className={cn(
              "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              toneWrap
            )}
            aria-hidden="true"
          >
            <Icon size={16} />
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-ink sm:text-3xl">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export function Alert({ variant = "info", title, className = "", children }) {
  const map = {
    error: {
      role: "alert",
      wrap: "bg-danger-soft border-red-200 text-danger-ink",
      Icon: CircleAlert,
    },
    success: {
      role: "status",
      wrap: "bg-success-soft border-emerald-200 text-success-ink",
      Icon: CircleCheck,
    },
    warning: {
      role: "status",
      wrap: "bg-warning-soft border-amber-200 text-warning-ink",
      Icon: TriangleAlert,
    },
    info: {
      role: "status",
      wrap: "bg-brand-soft border-brand-border text-indigo-900",
      Icon: Info,
    },
  };
  const { role, wrap, Icon } = map[variant] ?? map.info;

  return (
    <div
      role={role}
      className={cn(
        "animate-fade-in flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm",
        wrap,
        className
      )}
    >
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <Card className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {Icon && (
        <span
          className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand"
          aria-hidden="true"
        >
          <Icon size={22} />
        </span>
      )}
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {description && (
        <p className="mt-1.5 max-w-sm text-sm text-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function Skeleton({ className = "" }) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-slate-200/80", className)}
      aria-hidden="true"
    />
  );
}

export function CardSkeletonGrid({ count = 3 }) {
  return (
    <div
      className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
      role="status"
      aria-label="Loading content"
    >
      {Array.from({ length: count }).map((_, index) => (
        <Card key={index} className="space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-full" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
          <div className="flex items-center justify-between pt-1">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-16" />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function Breadcrumbs({ items }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-3">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <ChevronRight
                  size={14}
                  className="shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              )}
              {isLast || !item.to ? (
                <span
                  className={cn(
                    "truncate max-w-[16rem]",
                    isLast && "font-medium text-ink"
                  )}
                  aria-current={isLast ? "page" : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  className="transition-colors hover:text-brand hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Modal({
  title,
  description,
  close,
  busy = false,
  children,
  width = "max-w-lg",
}) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) {
          close();
        }
      }}
      className={cn(
        "m-auto w-[min(94vw,36rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-ink shadow-xl",
        width
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-sm text-muted">{description}</p>
          )}
        </div>
        <button
          type="button"
          onClick={close}
          disabled={busy}
          aria-label="Close dialog"
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:opacity-50"
        >
          <X size={18} />
        </button>
      </div>
      <div className="px-6 py-5">{children}</div>
    </dialog>
  );
}

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message, variant = "success") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
      const timer = setTimeout(() => dismiss(id), 3500);
      timers.current.set(id, timer);
    },
    [dismiss]
  );

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active.values()) clearTimeout(timer);
      active.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end"
      >
        {toasts.map((toast) => {
          const isError = toast.variant === "error";
          const Icon = isError ? CircleAlert : CircleCheck;
          return (
            <div
              key={toast.id}
              className={cn(
                "animate-toast-in pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg",
                isError
                  ? "border-red-200 bg-danger-soft text-danger-ink"
                  : "border-emerald-200 bg-surface text-ink"
              )}
            >
              <Icon
                size={17}
                className={isError ? "text-danger" : "text-success"}
                aria-hidden="true"
              />
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="cursor-pointer rounded p-0.5 text-muted hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { notify: () => {} };
  }
  return ctx;
}

export function CopyButton({ value, label = "Copy", toastMessage = "Copied to clipboard" }) {
  const [copied, setCopied] = useState(false);
  const { notify } = useToast();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notify(toastMessage);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("Copy failed — select and copy manually.", "error");
    }
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={handleCopy}
      aria-label={`${label}: ${value}`}
    >
      {copied ? (
        <>
          <Check size={13} className="animate-pop text-success" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy size={13} aria-hidden="true" />
          {label}
        </>
      )}
    </Button>
  );
}

export function CompletionMark({ size = 20, className = "" }) {
  return (
    <CircleCheck
      size={size}
      className={cn("animate-pop shrink-0 text-success", className)}
      aria-hidden="true"
    />
  );
}

export function Field({ label, htmlFor, hint, error, children }) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-ink"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const inputClass = (hasError = false) =>
  cn(
    "block w-full min-w-0 rounded-lg border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2",
    hasError
      ? "border-danger focus:border-danger focus:ring-red-200"
      : "border-line focus:border-brand focus:ring-indigo-200"
  );