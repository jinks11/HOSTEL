/**
 * @fileoverview Shared sign-in screen for Frontend-web.
 * Authenticates via JWT (`/api/token/`), fetches `/api/profile/` to determine user role,
 * and routes tenants (`student`) vs landlords (`SuperAdmin`) to their home dashboards.
 */

import React, { useState, useMemo, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
// keep Colors for fallback/default values
import Colors from "../constants/Colors";
import { useTheme } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import HeaderBack from "../components/HeaderBack";
import { loginRequest, Storage, clearAuthTokens } from "../lib/api";
import { showAlert } from "../lib/dialogs";

export default function Login() {
  const router = useRouter();
  const { groupId, paymentReference, hostelForm, hostelId } = useLocalSearchParams();
  const theme = useTheme?.() || { colors: Colors };
  const colors = theme.colors || Colors;
  const { refreshProfile } = useAuth();
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Migrate older sign-ins that stored the password alongside the email.
  useEffect(() => {
    let mounted = true;
    async function loadRememberedEmail() {
      let savedEmail = await Storage.getItem("rememberedEmail");
      const legacy = await Storage.getItem("rememberedCredentials");
      if (legacy !== null) {
        await Storage.deleteItem("rememberedCredentials");
        try {
          const parsed = JSON.parse(legacy);
          if (!savedEmail && typeof parsed?.email === "string" && parsed.email) {
            savedEmail = parsed.email;
            await Storage.setItem("rememberedEmail", savedEmail);
          }
        } catch {
          // A malformed legacy record can be discarded.
        }
      }
      if (mounted && savedEmail) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    }
    loadRememberedEmail();
    return () => { mounted = false; };
  }, []);

  // Handle login with backend JWT authentication
  const handleLogin = async () => {
    if (!email || !password) {
      showAlert("Missing Information", "Please enter both your email address and password to continue.");
      return;
    }

    try {
      setIsLoading(true);
      await loginRequest(email, password);

      // Sync AuthContext and inspect role
      const profileData = await refreshProfile();
      const userRole = profileData?.role;

      if (!userRole) {
        showAlert("Error", "Unable to determine user role. Please try logging in again.");
        await clearAuthTokens();
        setIsLoading(false);
        return;
      }

      try {
        if (rememberMe) {
          await Storage.setItem("rememberedEmail", email);
        } else {
          await Storage.deleteItem("rememberedEmail");
        }
      } catch (e) {
        console.log("⚠️ Error handling remember me:", e);
      }

      if (userRole === "SuperAdmin") {
        if (hostelForm === "add") {
          router.replace("/(super_admin)/AddHostel");
        } else if (hostelForm === "edit" && typeof hostelId === "string" && /^\d+$/.test(hostelId)) {
          router.replace({ pathname: "/(super_admin)/EditHostel", params: { id: hostelId } });
        } else {
          router.replace("/(super_admin)/Home");
        }
      } else if (userRole === "student") {
        if (typeof groupId === "string" && /^[0-9a-f-]{36}$/i.test(groupId)) {
          router.replace({ pathname: "/Groupconfirmationpage", params: { groupId } });
        } else if (typeof paymentReference === "string" && paymentReference) {
          router.replace({ pathname: "/(tenant)/Payment", params: { reference: paymentReference } });
        } else {
          router.replace("/(tenant)/Home");
        }
      } else {
        showAlert("Error", `Unknown user role: ${userRole}`);
        await clearAuthTokens();
        setIsLoading(false);
        return;
      }
    } catch (error) {
      let errorMessage = "Login failed. Please try again.";
      const data = error.response?.data;
      if (error.response?.status === 401) {
        errorMessage = "Invalid email or password";
      } else if (data && typeof data === "object") {
        const firstKey = Object.keys(data)[0];
        const firstVal = data[firstKey];
        if (Array.isArray(firstVal) && firstVal.length) {
          errorMessage = `${firstKey}: ${firstVal[0]}`;
        } else if (typeof firstVal === "string") {
          errorMessage = `${firstKey}: ${firstVal}`;
        } else if (data.detail) {
          errorMessage = data.detail;
        } else if (data.error) {
          errorMessage = data.error;
        }
      } else if (typeof data === "string") {
        errorMessage = data;
      } else if (error.message) {
        errorMessage = error.message;
      }

      showAlert("Login Failed", errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  // create themed styles so UI adapts to light/dark and centers nicely on desktop web
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          flex: 1,
          padding: 20,
          justifyContent: "center",
          width: "100%",
          maxWidth: 460,
          alignSelf: "center",
          backgroundColor: colors.background,
        },
        title: { fontSize: 22, fontWeight: "bold", textAlign: "center", color: colors.textDark },
        subtitle: { fontSize: 14, textAlign: "center", color: colors.muted, marginBottom: 30 },
        input: {
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 6,
          padding: 12,
          marginBottom: 15,
          backgroundColor: colors.inputBackground,
          color: colors.textDark,
        },
        rememberRow: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
        rememberText: { color: colors.textDark },
        button: { backgroundColor: colors.primary, padding: 14, borderRadius: 8 },
        buttonText: { color: "#fff", textAlign: "center", fontWeight: "bold" },
        footerText: { textAlign: "center", marginTop: 16, color: colors.textMuted },
        signUp: { color: colors.primary, fontWeight: "bold" },
        landlordText: { textAlign: "center", marginTop: 12, color: colors.textMuted },
        landlordLink: { color: colors.primary, fontWeight: "bold" },
        fieldLabel: {
          fontSize: 15,
          fontWeight: "600",
          color: colors.textDark,
          marginBottom: 6,
          marginTop: 4,
        },
        customCheckbox: {
          width: 20,
          height: 20,
          borderWidth: 2,
          borderColor: colors.primary,
          borderRadius: 4,
          marginRight: 8,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: rememberMe ? colors.primary : colors.background,
        },
        inputContainer: {
          position: "relative",
          flexDirection: "row",
          alignItems: "center",
        },
        passwordInput: {
          flex: 1,
          paddingRight: 45,
        },
        eyeIcon: {
          position: "absolute",
          right: 10,
          padding: 3,
          top: 10,
        },
        headerContainer: {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          // nudge the back button a bit closer to the top while keeping safe-area
          paddingTop: Math.max(insets.top - 100, 4),
        },
      }),
    [colors, rememberMe, insets.top]
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.background }}>
        <View style={styles.container}>
          <View style={styles.headerContainer}>
            <HeaderBack onPress={() => router.replace("/")} close />
          </View>
          <Text style={styles.title}>Welcome Back!</Text>
          <Text style={styles.subtitle}>
            Log in to continue your hostel search and manage your applications.
          </Text>

          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.placeholder}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          
          <Text style={styles.fieldLabel}>Password</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              placeholder="Password"
              placeholderTextColor={colors.placeholder}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowPassword(!showPassword)}
            >
              <MaterialIcons
                name={showPassword ? "visibility" : "visibility-off"}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.rememberRow}>
            <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
              <TouchableOpacity
                style={styles.customCheckbox}
                onPress={() => setRememberMe(!rememberMe)}
              >
                {rememberMe && <MaterialIcons name="check" size={14} color="#fff" />}
              </TouchableOpacity>
              <Text style={styles.rememberText}>Remember my email</Text>
            </View>
            <TouchableOpacity onPress={() => router.push("/PasswordReset")}>
              <Text style={[styles.rememberText, { color: colors.primary, fontWeight: "600" }]}>Forgot Password?</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.button, isLoading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Login</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.footerText}>
            Don't have an account?{" "}
            <Text
              style={styles.signUp}
              onPress={() => router.push("/Usertype")}
            >
              Sign up
            </Text>
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
