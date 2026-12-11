/*
Overview:
- Super admin screen for deleting the account.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles confirmation and deletion flow; routed via Expo Router.
*/

// app/(super_admin)/DeleteAccount.jsx
import React, { useState } from "react";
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
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { deleteAccount, getProfile } from "../../services/api";

export default function DeleteAccount() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [currentPassword, setCurrentPassword] = useState("");

  React.useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await getProfile();
      setProfileData(res.data);
    } catch (err) {
      console.error("Error fetching profile:", err);
    }
  };

  const handleDeleteAccount = async () => {
    Alert.alert(
      "Delete Account Permanently",
      "Are you sure you want to permanently delete your account? This action cannot be undone.",
      [
        { text: "Cancel", onPress: () => {} },
        {
          text: "Delete My Account",
          onPress: confirmDelete,
          style: "destructive",
        },
      ]
    );
  };

  const confirmDelete = async () => {
    try {
      setLoading(true);
      await deleteAccount(currentPassword);
      Alert.alert("Success", "Your account has been deleted successfully", [
        { text: "OK", onPress: () => router.replace("/Login") }
      ]);
    } catch (err) {
      let errorMessage = "Failed to delete account. Please try again.";
      const data = err?.response?.data;
      if (data) {
        if (typeof data === "string") {
          errorMessage = data;
        } else if (typeof data === "object") {
          if (data.detail) {
            errorMessage = data.detail;
          } else {
            const firstKey = Object.keys(data)[0];
            const firstValue = data[firstKey];
            if (Array.isArray(firstValue)) {
              errorMessage = `${firstKey}: ${firstValue[0]}`;
            } else if (typeof firstValue === "string") {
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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.background }]}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Delete Account</Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{ paddingBottom: 100 + insets.bottom, paddingHorizontal: 20 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.warningCard, { backgroundColor: "#fee2e2" }]}
          >
            <Ionicons name="alert-circle-outline" size={24} color="#dc2626" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[styles.warningTitle, { color: "#991b1b" }]}>This action is permanent</Text>
              <Text style={[styles.warningText, { color: "#7f1d1d" }]}
              >
                Your account, profile data, and related records will be deleted permanently.
              </Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Account Status</Text>

            <View style={[styles.statusCard, { backgroundColor: colors.card }]}>
              <View style={styles.statusItem}>
                <Text style={[styles.statusLabel, { color: colors.textMuted }]}>Email</Text>
                <Text style={[styles.statusValue, { color: colors.textDark }]}>{profileData?.email || "N/A"}</Text>
              </View>
              <View style={[styles.statusDivider, { backgroundColor: colors.border }]} />
              <View style={styles.statusItem}>
                <Text style={[styles.statusLabel, { color: colors.textMuted }]}>Name</Text>
                <Text style={[styles.statusValue, { color: colors.textDark }]}>{profileData?.name || "N/A"}</Text>
              </View>
            </View>
          </View>

          <TextInput
            accessibilityLabel="Current password"
            autoComplete="current-password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            placeholder="Current password"
            placeholderTextColor={colors.textMuted}
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 12,
              color: colors.textDark,
              padding: 12,
              marginBottom: 14,
            }}
          />

          <TouchableOpacity
            style={[
              styles.deleteButton,
              { backgroundColor: "#dc2626", opacity: loading ? 0.6 : 1 },
            ]}
            onPress={handleDeleteAccount}
            disabled={loading || !currentPassword}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={20} color="#fff" />
                <Text style={styles.deleteButtonText}>Permanently Delete Account</Text>
              </>
            )}
          </TouchableOpacity>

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
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: { fontSize: 20, fontWeight: "800", letterSpacing: -0.5 },
  backButton: { width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center" },
  scrollView: { flex: 1 },
  warningCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    gap: 12,
  },
  warningTitle: { fontSize: 14, fontWeight: "700", marginBottom: 4 },
  warningText: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 12, paddingHorizontal: 4 },
  statusCard: { borderRadius: 12, padding: 16 },
  statusItem: { paddingVertical: 12 },
  statusLabel: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  statusValue: { fontSize: 15, fontWeight: "700" },
  statusDivider: { height: 1 },
  deleteButton: {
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
  deleteButtonText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  cancelButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 30,
  },
  cancelButtonText: { fontSize: 16, fontWeight: "700" },
});
