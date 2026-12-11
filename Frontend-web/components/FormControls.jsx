import React, { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";

import { design } from "../constants/Colors";

export function FormField({ label, ...inputProps }) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textDark }]}>{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        onFocus={(event) => { setFocused(true); inputProps.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); inputProps.onBlur?.(event); }}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          { backgroundColor: colors.inputBackground, borderColor: focused ? colors.focus : colors.controlBorder, color: colors.textDark },
          inputProps.multiline && styles.multiline,
          inputProps.style,
        ]}
      />
    </View>
  );
}

export function FormButton({
  label, onPress, secondary = false, variant = secondary ? "secondary" : "primary",
  icon, iconOnly = false, disabled = false, loading = false, selected,
}) {
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const busy = loading || pending;
  const blocked = disabled || busy;
  const primary = variant === "primary";
  const destructive = variant === "destructive";
  const foreground = primary ? colors.onPrimary : destructive ? colors.onError : colors.onSecondary;
  const fill = primary ? colors.primary : destructive ? colors.error
    : variant === "secondary" ? colors.secondary : "transparent";
  const hover = primary ? colors.primaryHover : destructive ? colors.errorHover : colors.hover;
  const down = primary ? colors.primaryPressed : destructive ? colors.errorPressed : colors.activeNavBackground;

  const activate = (event) => {
    if (blocked || running.current) return;
    running.current = true;
    let result;
    try {
      result = onPress?.(event);
    } catch (error) {
      running.current = false;
      throw error;
    }
    if (!result || typeof result.then !== "function") {
      running.current = false;
      return result;
    }
    setPending(true);
    return Promise.resolve(result).finally(() => {
      running.current = false;
      setPending(false);
    });
  };

  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label}
      aria-busy={busy} aria-pressed={selected} accessibilityState={{ disabled: blocked, busy, selected }}
      disabled={blocked} onPress={activate}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.button, iconOnly && styles.iconButton,
        {
          backgroundColor: blocked ? colors.inputBackground : pressed ? down : hovered ? hover : fill,
          borderColor: focused ? colors.focus : variant === "outline" || blocked ? colors.controlBorder : "transparent",
        },
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={colors.textMuted} />
        : icon?.(blocked ? colors.textMuted : foreground)}
      {!iconOnly && <Text style={[styles.label, { color: blocked ? colors.textMuted : foreground }]}>{label}</Text>}
    </Pressable>
  );
}

export const formStyles = StyleSheet.create({
  page: { padding: 24, paddingBottom: 100, gap: 16 },
  card: { padding: 20, borderRadius: 14, borderWidth: 1, gap: 14 },
  title: { fontSize: 28, fontWeight: "700" },
  heading: { fontSize: 18, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 22 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  error: { color: "#dc2626", fontSize: 15 },
});

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: "600" },
  input: { borderWidth: 1, borderRadius: 8, minHeight: 44, padding: 10, fontSize: 16 },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  button: {
    minHeight: design.target, minWidth: design.target, borderWidth: 2, borderRadius: design.radius.control,
    paddingHorizontal: design.space.md, flexDirection: "row", gap: design.space.sm, alignItems: "center", justifyContent: "center",
  },
  iconButton: { width: design.target, paddingHorizontal: 0 },
});
