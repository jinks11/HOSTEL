/*
Overview:
- Tenant screen for changing account password.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles UI and actions to update password securely; routed via Expo Router.
*/

// app/ChangePassword.jsx
import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { changePassword } from "../../services/api";

export default function ChangePassword() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  // Password states
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  
  // Visibility states
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  // Error states
  const [currentPasswordError, setCurrentPasswordError] = useState("");
  const [newPasswordError, setNewPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  
  // Loading state
  const [loading, setLoading] = useState(false);

  // Password strength checker (same as onboarding)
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

  const passwordStrength = useMemo(() => checkPasswordStrength(newPassword), [newPassword]);

  const hasUniqueCharacters = (pwd) => new Set(pwd).size >= 4;

  const handleCurrentPasswordChange = (text) => {
    setCurrentPassword(text);
    if (text) {
      setCurrentPasswordError("");
    }
  };

  const handleNewPasswordChange = (text) => {
    setNewPassword(text);
    if (text && confirmPassword && text !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
    }
    if (text) {
      const strength = checkPasswordStrength(text);
      if (strength.score < 3) {
        setNewPasswordError("Password is too weak");
      } else if (!hasUniqueCharacters(text)) {
        setNewPasswordError("Password must contain at least 4 unique characters");
      } else {
        setNewPasswordError("");
      }
    } else {
      setNewPasswordError("");
    }
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (text && newPassword && text !== newPassword) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
    }
  };

  const isFormValid = () => {
    return (
      currentPassword &&
      !currentPasswordError &&
      newPassword &&
      !newPasswordError &&
      confirmPassword &&
      !confirmPasswordError &&
      newPassword === confirmPassword &&
      passwordStrength.score >= 3 &&
      hasUniqueCharacters(newPassword)
    );
  };

  const handleChangePassword = async () => {
    try {
      if (!isFormValid()) {
        Alert.alert("Validation Error", "Please fix all errors before proceeding");
        return;
      }

      setLoading(true);

      const response = await changePassword({
        old_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      Alert.alert("Success", "Password changed successfully", [
        { 
          text: "OK", 
          onPress: () => router.back() 
        }
      ]);

      // Clear form
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      
      let errorMessage = "Failed to change password. Please try again.";
      
      // Handle specific backend errors
      const data = err?.response?.data;
      if (data) {
        if (typeof data === 'string') {
          errorMessage = data;
        } else if (typeof data === 'object') {
          // Check for common error fields
          if (data.old_password) {
            errorMessage = Array.isArray(data.old_password) 
              ? data.old_password[0] 
              : data.old_password;
          } else if (data.new_password) {
            errorMessage = Array.isArray(data.new_password) 
              ? data.new_password[0] 
              : data.new_password;
          } else if (data.detail) {
            errorMessage = data.detail;
          } else {
            // Get first error from object
            const firstKey = Object.keys(data)[0];
            const firstValue = data[firstKey];
            if (Array.isArray(firstValue)) {
              errorMessage = `${firstKey}: ${firstValue[0]}`;
            } else if (typeof firstValue === 'string') {
              errorMessage = `${firstKey}: ${firstValue}`;
            }
          }
        }
      }
      
      Alert.alert("Error", errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={{ flex: 1 }} 
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.background }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Change Password</Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{ paddingBottom: 100 + insets.bottom, paddingHorizontal: 20 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Info Card */}
          <View style={[styles.infoCard, { backgroundColor: colors.card }]}>
            <Ionicons name="information-circle-outline" size={20} color={colors.primary} />
            <Text style={[styles.infoText, { color: colors.textDark }]}>
              For security, you'll need to verify your current password before changing it.
            </Text>
          </View>

          {/* Current Password Section */}
          <View style={styles.section}>
            
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Current Password</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={[
                    styles.input,
                    currentPasswordError && styles.inputError,
                    { 
                      color: colors.textDark,
                      backgroundColor: colors.inputBackground,
                      borderColor: currentPasswordError ? "#ef4444" : colors.border,
                    }
                  ]}
                  placeholder="Enter your current password"
                  placeholderTextColor={colors.textMuted}
                  value={currentPassword}
                  onChangeText={handleCurrentPasswordChange}
                  secureTextEntry={!showCurrentPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.eyeIcon}
                  onPress={() => setShowCurrentPassword((s) => !s)}
                >
                  <MaterialIcons
                    name={showCurrentPassword ? "visibility" : "visibility-off"}
                    size={22}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
              {currentPasswordError && (
                <Text style={styles.errorText}>{currentPasswordError}</Text>
              )}
            </View>
          </View>

          {/* New Password Section */}
          <View style={styles.section}>
            
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>New Password</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={[
                    styles.input,
                    newPasswordError && styles.inputError,
                    { 
                      color: colors.textDark,
                      backgroundColor: colors.inputBackground,
                      borderColor: newPasswordError ? "#ef4444" : colors.border,
                    }
                  ]}
                  placeholder="Create a new password"
                  placeholderTextColor={colors.textMuted}
                  value={newPassword}
                  onChangeText={handleNewPasswordChange}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.eyeIcon}
                  onPress={() => setShowNewPassword((s) => !s)}
                >
                  <MaterialIcons
                    name={showNewPassword ? "visibility" : "visibility-off"}
                    size={22}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              </View>
              {newPasswordError && (
                <Text style={styles.errorText}>{newPasswordError}</Text>
              )}
            </View>

            {/* Password Strength Indicator */}
            {newPassword && (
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
            {newPassword && (
              <View style={[styles.requirementsContainer, { backgroundColor: colors.card }]}>
                <Text style={[styles.requirementsTitle, { color: colors.textDark }]}>Password must contain:</Text>
                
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
                    name={hasUniqueCharacters(newPassword) ? "check-circle" : "radio-button-unchecked"}
                    size={16}
                    color={hasUniqueCharacters(newPassword) ? "#10b981" : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.requirementText,
                      {
                        color: hasUniqueCharacters(newPassword) ? "#10b981" : colors.textMuted,
                      },
                    ]}
                  >
                    At least 4 unique characters
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Confirm Password Section */}
          <View style={styles.section}>
        
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Confirm New Password</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={[
                    styles.input,
                    confirmPasswordError && styles.inputError,
                    { 
                      color: colors.textDark,
                      backgroundColor: colors.inputBackground,
                      borderColor: confirmPasswordError ? "#ef4444" : colors.border,
                    }
                  ]}
                  placeholder="Confirm your new password"
                  placeholderTextColor={colors.textMuted}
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
              {confirmPasswordError && (
                <Text style={styles.errorText}>{confirmPasswordError}</Text>
              )}
              {confirmPassword && newPassword === confirmPassword && !confirmPasswordError && (
                <Text style={styles.helpText}>Passwords match</Text>
              )}
            </View>
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[
              styles.submitButton,
              {
                backgroundColor: isFormValid() ? colors.primary : colors.border,
                opacity: isFormValid() ? 1 : 0.6,
              }
            ]}
            onPress={handleChangePassword}
            disabled={!isFormValid() || loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="lock-closed-outline" size={20} color="#fff" />
                <Text style={styles.submitButtonText}>Change Password</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Cancel Button */}
          <TouchableOpacity
            style={[styles.cancelButton, { borderColor: colors.border }]}
            onPress={() => router.back()}
            disabled={loading}
          >
            <Text style={[styles.cancelButtonText, { color: colors.textDark }]}>Cancel</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  scrollView: {
    flex: 1,
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    gap: 12,
  },
  infoText: {
    fontSize: 13,
    fontWeight: "500",
    flex: 1,
    lineHeight: 18,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
  },
  inputContainer: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    paddingRight: 45,
  },
  inputError: {
    borderColor: "#ef4444",
  },
  eyeIcon: {
    position: "absolute",
    right: 12,
    padding: 4,
  },
  errorText: {
    color: "#ef4444",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 4,
  },
  helpText: {
    color: "#10b981",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 4,
  },
  strengthContainer: {
    marginBottom: 12,
    marginTop: 8,
  },
  strengthBar: {
    height: 4,
    backgroundColor: "#e5e7eb",
    borderRadius: 2,
    overflow: "hidden",
    marginBottom: 6,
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
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
  },
  requirementsTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 10,
  },
  requirementItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    gap: 8,
  },
  requirementText: {
    fontSize: 12,
  },
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
    marginBottom: 12,
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  submitButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  cancelButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 30,
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
});
