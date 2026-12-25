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
  const target = new Date(iso).getTime();
  const diffMs = target - Date.now();
  const absHours = Math.round(Math.abs(diffMs) / 3_600_000);
  const absDays = Math.round(Math.abs(diffMs) / 86_400_000);

  if (isCompleted) {
    return diffMs < 0 ? "Deadline passed" : `Due ${formatShortDate(iso)}`;
  }

  if (diffMs < 0) {
    if (absHours < 1) return "Overdue just now";
    if (absHours < 24) return `Overdue by ${absHours}h`;
    return `Overdue by ${absDays}d`;
  }

  if (absHours < 1) return "Due in under 1 hour";
  if (absHours < 24) return `Due in ${absHours}h`;
  if (absDays === 1) return "Due tomorrow";
  return `Due in ${absDays} days`;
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