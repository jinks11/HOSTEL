/**
 * @fileoverview Cross-platform alert and confirmation helpers for Frontend-web.
 * React Native Web's `Alert.alert` does not reliably support multi-button confirmation
 * dialogs across browsers, so this module falls back to `window.alert` / `window.confirm`
 * on web while preserving native `Alert.alert` on iOS/Android.
 */

import { Alert, Platform } from "react-native";

/**
 * Displays a single-action informational alert on both web and native.
 *
 * @param {string} title - Alert heading.
 * @param {string} message - Alert body message.
 * @param {() => void} [onOk] - Optional callback invoked after acknowledgment.
 */
export function showAlert(title, message, onOk) {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.alert(title ? `${title}\n\n${message}` : message);
    onOk?.();
    return;
  }

  Alert.alert(title, message, [
    { text: "OK", onPress: () => onOk?.() },
  ]);
}

/**
 * Displays a two-option confirmation dialog on both web and native.
 *
 * @param {string} title - Confirmation title.
 * @param {string} message - Confirmation message describing the action.
 * @param {() => void | Promise<void>} onConfirm - Callback run if the user confirms.
 * @param {{ confirmText?: string, cancelText?: string, destructive?: boolean }} [options]
 */
export function showConfirm(title, message, onConfirm, options = {}) {
  const {
    confirmText = "Confirm",
    cancelText = "Cancel",
    destructive = false,
  } = options;

  if (Platform.OS === "web" && typeof window !== "undefined") {
    const confirmed = window.confirm(title ? `${title}\n\n${message}` : message);
    if (confirmed) {
      onConfirm?.();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelText, style: "cancel" },
    {
      text: confirmText,
      style: destructive ? "destructive" : "default",
      onPress: () => onConfirm?.(),
    },
  ]);
}
