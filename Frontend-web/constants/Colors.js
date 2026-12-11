// Shared theme roles. Keep the existing keys for screens that consume the palettes directly.
export const design = {
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  radius: { control: 10, card: 16, pill: 24 },
  type: { body: 16, label: 15, small: 13, title: 28 },
  target: 44,
  shadow: { shadowColor: "#15283B", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  motion: { instant: 0, short: 120 },
};

export const lightColors = {
  primary: "#1769B5", primaryDark: "#0F538F", onPrimary: "#FFFFFF",
  primaryHover: "#125C9F", primaryPressed: "#104E86",
  secondary: "#E6EFF9", onSecondary: "#193D62", hover: "#D7E6F5",
  activeNavBackground: "#D9EBFC", activeNavText: "#104D85",
  focus: "#075CA6", controlBorder: "#718296",
  background: "#FFFFFF", navigationBarBackground: "#FFFFFF",
  card: "#F8FAFC", inputBackground: "#F3F4F6", border: "#E0E5EC",
  textDark: "#111827", textMuted: "#526173", muted: "#526173",
  placeholder: "#586578", viewText: "#111827",
  success: "#11633F", successSurface: "#E4F4EB",
  warning: "#79500B", warningSurface: "#FFF2D8",
  error: "#A52332", errorSurface: "#FCE9EC", onError: "#FFFFFF",
  errorHover: "#8E1B2A", errorPressed: "#781625",
  info: "#174F86", infoSurface: "#E4EFFA",
};

export const darkColors = {
  primary: "#3370AD", primaryDark: "#286297", onPrimary: "#FFFFFF",
  primaryHover: "#3472B1", primaryPressed: "#275987",
  secondary: "#34485D", onSecondary: "#E1EEFF", hover: "#40566D",
  activeNavBackground: "#283E54", activeNavText: "#ABD5FF",
  focus: "#A5D2FF", controlBorder: "#8999AA",
  background: "#313233", navigationBarBackground: "#313233",
  card: "#3A3A3C", inputBackground: "#303438", border: "#51565C",
  textDark: "#FFFFFF", textMuted: "#D1D5DB", muted: "#D1D5DB",
  placeholder: "#B7C1CE", viewText: "#FFFFFF",
  success: "#ABEDC7", successSurface: "#224434",
  warning: "#FFDC95", warningSurface: "#524024",
  error: "#FFBAC3", errorSurface: "#542F38", onError: "#3B101B",
  errorHover: "#FFC8D0", errorPressed: "#EEA4B0",
  info: "#BADBFF", infoSurface: "#293F55",
};

export default lightColors;
