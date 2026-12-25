import { useCallback, useRef, useState } from "react";
import { extractErrorMessage } from "../utils/format";

export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(async (fn) => {
    if (lock.current) return { ok: false, skipped: true };

    lock.current = true;
    setBusy(true);
    setError("");

    try {
      const result = await fn();
      return { ok: true, result };
    } catch (err) {
      const message = extractErrorMessage(err);
      setError(message);
      return { ok: false, error: err, message };
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);

  const clearError = useCallback(() => setError(""), []);

  return { busy, error, setError, clearError, run };
}