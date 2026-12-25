import { useCallback, useEffect, useRef, useState } from "react";
import { extractErrorMessage } from "../utils/format";

/**
 * Abortable async loader with soft reload support:
 * - Initial fetch shows `loading: true` (render skeletons).
 * - Subsequent `reload()` keeps existing `data` mounted with `refreshing: true`
 *   so modals, tabs, and filter selections never flash or reset.
 */
export function useAsyncData(loader, deps = []) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const [version, setVersion] = useState(0);
  const [state, setState] = useState({
    data: undefined,
    error: "",
    loading: true,
    refreshing: false,
  });

  const reload = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);

  const setData = useCallback((updater) => {
    setState((prev) => ({
      ...prev,
      data: typeof updater === "function" ? updater(prev.data) : updater,
    }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    setState((prev) => ({
      ...prev,
      error: "",
      loading: prev.data === undefined,
      refreshing: prev.data !== undefined,
    }));

    Promise.resolve()
      .then(() => loaderRef.current(controller.signal))
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            data,
            error: "",
            loading: false,
            refreshing: false,
          });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          error: extractErrorMessage(err),
          loading: false,
          refreshing: false,
        }));
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return {
    ...state,
    reload,
    setData,
  };
}