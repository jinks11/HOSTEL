/**
 * @fileoverview Cross-platform clickable date picker field for Frontend-app.
 * Wraps the entire row (text, padding, and calendar icon) in a single touch target
 * so tapping anywhere inside the control opens the native or web date picker.
 */

import React, { useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useTheme } from "../contexts/ThemeContext";

/**
 * Safely parses `YYYY-MM-DD`, `MM/DD/YYYY`, or ISO date strings into a valid Date object.
 */
export function parseDateValue(rawValue) {
  if (!rawValue) return null;
  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? null : rawValue;
  }
  const str = String(rawValue).trim();
  if (!str) return null;
  const slashDate = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const isoDate = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (slashDate || isoDate) {
    const [, year, month, day] = isoDate || [null, slashDate[3], slashDate[1], slashDate[2]];
    const date = new Date(2000, 0, 1);
    date.setFullYear(Number(year), Number(month) - 1, Number(day));
    return date.getMonth() + 1 === Number(month) && date.getDate() === Number(day)
      ? date
      : null;
  }

  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function toIsoDateString(date) {
  if (!date || Number.isNaN(date.getTime())) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDateOutput(date, outputFormat = "MM/DD/YYYY") {
  if (!date || Number.isNaN(date.getTime())) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  if (outputFormat === "YYYY-MM-DD") {
    return `${yyyy}-${mm}-${dd}`;
  }
  return `${mm}/${dd}/${yyyy}`;
}

export default function DatePickerField({
  value,
  onChange,
  placeholder = "mm/dd/yyyy",
  outputFormat = "MM/DD/YYYY",
  maximumDate,
  minimumDate,
  style,
  accessibilityLabel = "Select date",
}) {
  const { colors } = useTheme();
  const [showNativePicker, setShowNativePicker] = useState(false);
  const webInputRef = useRef(null);

  const parsedDate = useMemo(() => parseDateValue(value), [value]);
  const isoValue = useMemo(() => toIsoDateString(parsedDate), [parsedDate]);
  const minIso = useMemo(
    () => (minimumDate ? toIsoDateString(minimumDate) : undefined),
    [minimumDate]
  );
  const maxIso = useMemo(
    () => (maximumDate ? toIsoDateString(maximumDate) : undefined),
    [maximumDate]
  );

  const openPicker = () => {
    if (Platform.OS === "web") {
      const input = webInputRef.current;
      if (!input) return;
      input.focus();
      if (typeof input.showPicker === "function") {
        try {
          input.showPicker();
          return;
        } catch (_) {}
      }
      input.click();
      return;
    }
    setShowNativePicker(true);
  };

  const handleNativeChange = (event, selectedDate) => {
    setShowNativePicker(false);
    if (event?.type === "dismissed" || !selectedDate) return;
    onChange?.(formatDateOutput(selectedDate, outputFormat), selectedDate);
  };

  const handleWebChange = (e) => {
    const val = e?.target?.value;
    if (!val) {
      if (!e.target.validity?.badInput) onChange?.("", null);
      return;
    }
    if (e.target.validity?.valid === false) return;
    const picked = parseDateValue(val);
    if (picked) {
      onChange?.(formatDateOutput(picked, outputFormat), picked);
    }
  };

  return (
    <View>
      <TouchableOpacity
        style={[
          styles.field,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
          style,
        ]}
        onPress={openPicker}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        <View style={styles.contentRow} pointerEvents="none">
          <Text
            style={[
              styles.valueText,
              { color: value ? colors.textDark : colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {value || placeholder}
          </Text>
          <MaterialIcons
            name="calendar-today"
            size={20}
            color={colors.textMuted}
          />
        </View>

        {Platform.OS === "web" && (
          <input
            ref={webInputRef}
            type="date"
            aria-label={accessibilityLabel}
            value={isoValue}
            min={minIso}
            max={maxIso}
            onChange={handleWebChange}
            onClick={(e) => {
              if (typeof e.currentTarget.showPicker === "function") {
                try {
                  e.currentTarget.showPicker();
                } catch (_) {}
              }
            }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              width: "100%",
              height: "100%",
              opacity: 0,
              cursor: "pointer",
              zIndex: 10,
              border: "none",
              padding: 0,
              margin: 0,
            }}
          />
        )}
      </TouchableOpacity>

      {Platform.OS !== "web" && showNativePicker && (
        <DateTimePicker
          value={parsedDate || new Date(2000, 0, 1)}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={handleNativeChange}
          maximumDate={maximumDate}
          minimumDate={minimumDate}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    position: "relative",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 48,
    justifyContent: "center",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    width: "100%",
  },
  valueText: {
    fontSize: 15,
    flex: 1,
  },
});
