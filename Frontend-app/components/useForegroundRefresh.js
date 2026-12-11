import { useCallback, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

export function useForegroundRefresh(refresh) {
  const callback = useRef(refresh);
  callback.current = refresh;
  useFocusEffect(useCallback(() => {
    let running = false;
    let focused = true;
    const tick = async () => {
      if (running || !focused || AppState.currentState === "background" || AppState.currentState === "inactive") return;
      running = true;
      try { await callback.current(); } finally { running = false; }
    };
    const timer = setInterval(tick, 15000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") tick(); });
    return () => { focused = false; clearInterval(timer); subscription.remove(); };
  }, []));
}
