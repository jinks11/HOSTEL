import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";

export function FormField({ label, ...inputProps }) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.textDark }]}>{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark },
          inputProps.multiline && styles.multiline,
        ]}
      />
    </View>
  );
}

export function FormButton({ label, onPress, disabled = false, secondary = false }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? colors.card : colors.primary,
          borderColor: secondary ? colors.border : colors.primary,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={[styles.label, { color: secondary ? colors.textDark : "#fff" }]}>{label}</Text>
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
  button: { borderWidth: 1, borderRadius: 8, minHeight: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
});
