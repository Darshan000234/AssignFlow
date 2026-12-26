const byteEncoder = new TextEncoder();

export function utf8ByteLength(value) {
  return byteEncoder.encode(value || "").length;
}

export function formatDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatShortDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatRelativeDeadline(iso, isCompleted = false) {
  if (!iso) return "";

  const now = new Date();
  const target = new Date(iso);
  const diffMs = target.getTime() - now.getTime();

  if (!Number.isFinite(diffMs)) return "";

  if (isCompleted) {
    return diffMs < 0
      ? "Deadline passed"
      : `Due ${formatShortDate(iso)}`;
  }

  if (diffMs === 0) return "Due now";

  const overdue = diffMs < 0;
  const prefix = overdue ? "Overdue by" : "Due in";
  const elapsed = Math.abs(diffMs);

  if (elapsed < 60_000) {
    return overdue
      ? "Overdue by under 1 min"
      : "Due in under 1 min";
  }

  const minutes = Math.floor(elapsed / 60_000);
  const hours = Math.floor(minutes / 60);

  if (hours === 0) {
    return `${prefix} ${minutes} min`;
  }

  // Check whether the deadline falls on tomorrow's calendar date.
  if (!overdue && hours >= 24) {
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);

    if (target.toDateString() === tomorrow.toDateString()) {
      return "Due tomorrow";
    }
  }

  if (hours < 48) {
    const remainder = minutes % 60;

    return `${prefix} ${hours}h` +
      (remainder ? ` ${remainder}m` : "");
  }

  const days = Math.floor(hours / 24);
  const extraHours = hours % 24;

  return `${prefix} ${days} days` +
    (extraHours ? ` ${extraHours}h` : "");
}

export function toLocalDateTimeInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function extractErrorMessage(error) {
  if (!error) return "Something went wrong. Please try again.";
  return (
    error.response?.data?.error?.message ||
    (error.isAxiosError
      ? "Could not reach the server or verify the result. Refresh before retrying."
      : error.message || "Unexpected error")
  );
}

export function isValidOneDriveUrl(value) {
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port
    ) {
      return false;
    }
    const host = url.hostname;
    const allowed =
      host === "1drv.ms" ||
      host === "onedrive.live.com" ||
      /^[a-z0-9-]+\.sharepoint\.com$/.test(host);
    return allowed && (url.pathname !== "/" || Boolean(url.search));
  } catch {
    return false;
  }
}

export function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}