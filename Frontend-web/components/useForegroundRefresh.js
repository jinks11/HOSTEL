import { useCallback, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

export function useForegroundRefresh(refresh, { enabled = true, intervalMs = 15000 } = {}) {
  const callback = useRef(refresh);
  callback.current = refresh;

  useFocusEffect(useCallback(() => {
    if (!enabled) return undefined;

    let running = false;
    let focused = true;
    const page = typeof document === "undefined" ? null : document;
    const isCurrent = () => focused
      && AppState.currentState !== "background"
      && AppState.currentState !== "inactive"
      && !page?.hidden;

    const tick = async () => {
      if (running || !isCurrent()) return;
      running = true;
      try {
        await callback.current(isCurrent);
      } catch {
        // Keep the last successful view and retry on the next refresh.
      } finally {
        running = false;
      }
    };

    const timer = setInterval(tick, intervalMs);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") tick();
    });
    page?.addEventListener("visibilitychange", tick);
    return () => {
      focused = false;
      clearInterval(timer);
      subscription.remove();
      page?.removeEventListener("visibilitychange", tick);
    };
  }, [enabled, intervalMs]));
}

export function useAvailabilityRefresh(refresh, enabled = true) {
  useForegroundRefresh(refresh, { enabled, intervalMs: 5000 });
}
