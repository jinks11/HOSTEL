/*
Overview:
- Tenant onboarding step 4.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Implements password setup with strength checks and validation; routed via Expo Router.
*/

// app//Onboarding (Registration)/Tenant_Registration/Tenantonboarding4.jsx
import React, { useState, useMemo } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";

export default function Tenantonboarding4() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [password, setPassword] = useState(params.password || "");
  const [confirmPassword, setConfirmPassword] = useState(params.password2 || "");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");

  const styles = useMemo(() => createStyles(colors), [colors]);

  // Password strength checker (same as before)
  const checkPasswordStrength = (pwd) => {
    const checks = {
      length: pwd.length >= 8,
      uppercase: /[A-Z]/.test(pwd),
      lowercase: /[a-z]/.test(pwd),
      number: /[0-9]/.test(pwd),
      special: /[!@#$%^&*(),.?":{}|<>]/.test(pwd),
    };
    const score = Object.values(checks).filter(Boolean).length;
    let strength = "weak";
    let strengthColor = "#ef4444";
    if (score === 5) { strength = "very strong"; strengthColor = "#10b981"; }
    else if (score === 4) { strength = "strong"; strengthColor = "#22c55e"; }
    else if (score === 3) { strength = "moderate"; strengthColor = "#f59e0b"; }
    else if (score === 2) { strength = "weak"; strengthColor = "#ef4444"; }
    else { strength = "very weak"; strengthColor = "#dc2626"; }
    return { checks, strength, strengthColor, score };
  };

  const passwordStrength = useMemo(() => checkPasswordStrength(password), [password]);

  const hasUniqueCharacters = (pwd) => new Set(pwd).size >= 4;

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (text && confirmPassword && text !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
    }
    if (text) {
      const strength = checkPasswordStrength(text);
      if (strength.score < 3) setPasswordError("Password is too weak");
      else if (!hasUniqueCharacters(text)) setPasswordError("Password must contain at least 4 unique characters");
      else setPasswordError("");
    } else setPasswordError("");
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (text && password && text !== password) setConfirmPasswordError("Passwords do not match");
    else setConfirmPasswordError("");
  };

  const handleNext = async () => {
    const isPasswordValid = passwordStrength.score >= 3 && hasUniqueCharacters(password);
    const doPasswordsMatch = password === confirmPassword && password !== "";
    if (!isPasswordValid) { setPasswordError("Password does not meet requirements"); return; }
    if (!doPasswordsMatch) { setConfirmPasswordError("Passwords do not match"); return; }

    updateDraft({
      password,
      password2: confirmPassword,
    });

    // If coming from review, go back to review; otherwise continue to next step
    if (params.fromReview === "true") {
      router.replace({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding5" });
    } else {
      router.push({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding5" });
    }
  };

  const isFormValid = () => {
    return (
      password &&
      !passwordError &&
      confirmPassword &&
      !confirmPasswordError &&
      password === confirmPassword &&
      passwordStrength.score >= 3 &&
      hasUniqueCharacters(password)
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={4} total={5} />
          <Text style={styles.header}>Create Account</Text>
          <Text style={styles.sub}>
            Create a secure password to complete your account setup.
          </Text>

          <Text style={styles.fieldLabel}>Create Password</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[
                styles.input,
                passwordError && styles.inputError,
                { borderColor: passwordError ? "#ef4444" : colors.border },
              ]}
              placeholder="Create a password"
              placeholderTextColor={colors.placeholder}
              value={password}
              onChangeText={handlePasswordChange}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowPassword((s) => !s)}
            >
              <MaterialIcons
                name={showPassword ? "visibility" : "visibility-off"}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}

          {/* Password Strength Indicator */}
          {password && (
            <View style={styles.strengthContainer}>
              <View style={styles.strengthBar}>
                <View
                  style={[
                    styles.strengthFill,
                    {
                      width: `${(passwordStrength.score / 5) * 100}%`,
                      backgroundColor: passwordStrength.strengthColor,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.strengthText, { color: passwordStrength.strengthColor }]}>
                {passwordStrength.strength.charAt(0).toUpperCase() + passwordStrength.strength.slice(1)}
              </Text>
            </View>
          )}

          {/* Password Requirements */}
          {password && (
            <View style={styles.requirementsContainer}>
              <Text style={styles.requirementsTitle}>Password must contain:</Text>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.length ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.length ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.length ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  At least 8 characters
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.uppercase ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.uppercase ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.uppercase ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One uppercase letter
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.lowercase ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.lowercase ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.lowercase ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One lowercase letter
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.number ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.number ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.number ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One number
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.special ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.special ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.special ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One special character
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={hasUniqueCharacters(password) ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={hasUniqueCharacters(password) ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: hasUniqueCharacters(password) ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  At least 4 unique characters
                </Text>
              </View>
            </View>
          )}

          <Text style={styles.fieldLabel}>Confirm Password</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[
                styles.input,
                confirmPasswordError && styles.inputError,
                { borderColor: confirmPasswordError ? "#ef4444" : colors.border },
              ]}
              placeholder="Confirm your password"
              placeholderTextColor={colors.placeholder}
              value={confirmPassword}
              onChangeText={handleConfirmPasswordChange}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowConfirmPassword((s) => !s)}
            >
              <MaterialIcons
                name={showConfirmPassword ? "visibility" : "visibility-off"}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          {confirmPasswordError ? (
            <Text style={styles.errorText}>{confirmPasswordError}</Text>
          ) : null}
          {confirmPassword && password === confirmPassword && !confirmPasswordError && (
            <Text style={styles.helpText}>Passwords match</Text>
          )}

          <TouchableOpacity
            style={[
              styles.next,
              {
                backgroundColor: isFormValid() ? colors.primary : colors.border,
                opacity: isFormValid() ? 1 : 0.6,
              },
            ]}
            onPress={handleNext}
            disabled={!isFormValid()}
          >
            <Text style={styles.nextText}>{params.fromReview === "true" ? "Save & Return to Review" : "Next"}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    container: { padding: 20 },
    header: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textDark,
      marginTop: 6,
      marginBottom: 6,
      textAlign: "center",
    },
    sub: { color: colors.textMuted, marginBottom: 12, textAlign: "center" },
    fieldLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textDark,
      marginBottom: 4,
      marginLeft: 2,
      marginTop: 10,
    },
    inputContainer: {
      position: "relative",
      flexDirection: "row",
      alignItems: "center",
    },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      padding: 12,
      paddingRight: 45,
      fontSize: 14,
      backgroundColor: colors.inputBackground,
      color: colors.textDark,
      marginBottom: 6,
    },
    inputError: {
      borderColor: "#ef4444",
    },
    eyeIcon: {
      position: "absolute",
      right: 12,
      padding: 4,
    },
    checkingIndicator: {
      position: "absolute",
      right: 12,
    },
    checkIndicator: {
      position: "absolute",
      right: 12,
    },
    errorText: {
      color: "#ef4444",
      fontSize: 12,
      marginLeft: 4,
      marginTop: -4,
      marginBottom: 6,
    },
    helpText: {
      color: "#10b981",
      fontSize: 12,
      marginLeft: 4,
      marginTop: -4,
      marginBottom: 6,
    },
    strengthContainer: {
      marginBottom: 12,
      marginTop: 4,
    },
    strengthBar: {
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      overflow: "hidden",
      marginBottom: 4,
    },
    strengthFill: {
      height: "100%",
      borderRadius: 2,
    },
    strengthText: {
      fontSize: 12,
      fontWeight: "600",
    },
    requirementsContainer: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 12,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    requirementsTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textDark,
      marginBottom: 8,
    },
    requirementItem: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 6,
    },
    requirementText: {
      fontSize: 12,
      marginLeft: 8,
    },
    next: {
      paddingVertical: 14,
      borderRadius: 8,
      alignItems: "center",
      marginTop: 18,
      marginBottom: 30,
    },
    nextText: { color: "#fff", fontWeight: "700" },
  });
}

