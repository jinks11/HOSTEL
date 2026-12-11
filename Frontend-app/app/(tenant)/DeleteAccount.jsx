/*
Overview:
- Tenant screen for deleting the account.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles confirmation and deletion flow; routed via Expo Router.
*/

// app/DeleteAccount.jsx
import React, { useState, useEffect } from "react";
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
import { getProfile, deleteAccount } from "../../services/api";

export default function DeleteAccount() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [isOccupied, setIsOccupied] = useState(false);
  const [occupancyInfo, setOccupancyInfo] = useState(null);

  useEffect(() => {
    fetchProfileAndCheckOccupancy();
  }, []);

  const fetchProfileAndCheckOccupancy = async () => {
    try {
      setLoading(true);
      const res = await getProfile();
      setProfileData(res.data);

      // Check if user has any active applications (ACCEPTED or PAID status)
      // which indicates they are occupied in a hostel block
      const applications = res.data.applications || [];
      const activeApplications = applications.filter(
        (app) => app.status === "ACCEPTED" || app.status === "PAID"
      );

      if (activeApplications.length > 0) {
        setIsOccupied(true);
        const app = activeApplications[0];
        setOccupancyInfo({
          blockName: app.block?.name || "Unknown Block",
          status: app.status,
        });
      } else {
        setIsOccupied(false);
      }
    } catch (err) {
      console.error("Error fetching profile:", err);
      Alert.alert("Error", "Failed to load account information");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (isOccupied) {
      Alert.alert(
        "Cannot Delete Account",
        "You cannot delete your account while you are occupied in a hostel block. Please move out first."
      );
      return;
    }

    // Show confirmation alert
    Alert.alert(
      "Delete Account Permanently",
      "Are you sure you want to permanently delete your account? This action cannot be undone. All your data will be deleted.",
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
      setDeleting(true);

      // Call delete account endpoint
      await deleteAccount(currentPassword);

      Alert.alert("Success", "Your account has been deleted successfully", [
        {
          text: "OK",
          onPress: () => {
            router.replace("/Login");
          },
        },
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
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.background }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Delete Account
          </Text>
          <View style={{ width: 44 }} />
        </View>

        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textMuted }]}>
            Loading account information...
          </Text>
        </View>
      </View>
    );
  }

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
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Delete Account
          </Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{
            paddingBottom: 100 + insets.bottom,
            paddingHorizontal: 20,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Warning Card */}
          {isOccupied ? (
            <View style={[styles.warningCard, { backgroundColor: "#fee2e2" }]}>
              <Ionicons name="alert-circle-outline" size={24} color="#dc2626" />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text
                  style={[styles.warningTitle, { color: "#991b1b" }]}
                >
                  Account Cannot Be Deleted
                </Text>
                <Text style={[styles.warningText, { color: "#7f1d1d" }]}>
                  You are currently occupied at {occupancyInfo?.blockName}.
                  You cannot delete your account while occupied.
                </Text>
              </View>
            </View>
          ) : (
            <View style={[styles.infoCard, { backgroundColor: "#f0fdf4" }]}>
              <Ionicons
                name="information-circle-outline"
                size={24}
                color="#16a34a"
              />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.infoTitle, { color: "#15803d" }]}>
                  Your Account is Eligible for Deletion
                </Text>
                <Text style={[styles.infoText, { color: "#166534" }]}>
                  You are not currently occupied in any hostel block. You can
                  proceed with deleting your account.
                </Text>
              </View>
            </View>
          )}

          {/* Account Status Section */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
              Account Status
            </Text>

            <View style={[styles.statusCard, { backgroundColor: colors.card }]}>
              <View style={styles.statusItem}>
                <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
                  Email
                </Text>
                <Text style={[styles.statusValue, { color: colors.textDark }]}>
                  {profileData?.email || "N/A"}
                </Text>
              </View>

              <View
                style={[
                  styles.statusDivider,
                  { backgroundColor: colors.border },
                ]}
              />

              <View style={styles.statusItem}>
                <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
                  Name
                </Text>
                <Text style={[styles.statusValue, { color: colors.textDark }]}>
                  {profileData?.name || profileData?.first_name || "N/A"}
                </Text>
              </View>

              <View
                style={[
                  styles.statusDivider,
                  { backgroundColor: colors.border },
                ]}
              />

              <View style={styles.statusItem}>
                <Text style={[styles.statusLabel, { color: colors.textMuted }]}>
                  Occupancy Status
                </Text>
                <Text
                  style={[
                    styles.statusValue,
                    {
                      color: isOccupied ? "#dc2626" : "#16a34a",
                    },
                  ]}
                >
                  {isOccupied ? "Occupied" : "Not Occupied"}
                </Text>
              </View>
            </View>
          </View>

          {/* What Happens Section */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
              What Will Be Deleted
            </Text>

            <View style={[styles.consequenceCard, { backgroundColor: colors.card }]}>
              <View style={styles.consequenceItem}>
                <Ionicons name="trash-outline" size={20} color="#ef4444" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.consequenceTitle, { color: colors.textDark }]}>
                    Profile Information
                  </Text>
                  <Text style={[styles.consequenceText, { color: colors.textMuted }]}>
                    Your personal data, contact details, and education information
                  </Text>
                </View>
              </View>

              <View style={styles.consequenceSpacer} />

              <View style={styles.consequenceItem}>
                <Ionicons name="images-outline" size={20} color="#ef4444" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.consequenceTitle, { color: colors.textDark }]}>
                    Media Files
                  </Text>
                  <Text style={[styles.consequenceText, { color: colors.textMuted }]}>
                    Profile picture and student ID image
                  </Text>
                </View>
              </View>

              <View style={styles.consequenceSpacer} />

              <View style={styles.consequenceItem}>
                <Ionicons name="list-outline" size={20} color="#ef4444" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.consequenceTitle, { color: colors.textDark }]}>
                    Application History
                  </Text>
                  <Text style={[styles.consequenceText, { color: colors.textMuted }]}>
                    All hostel applications and preferences
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Action Buttons */}
          {!isOccupied && (
            <>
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
                  {
                    backgroundColor: "#dc2626",
                    opacity: deleting ? 0.6 : 1,
                  },
                ]}
                onPress={handleDeleteAccount}
                disabled={deleting || !currentPassword}
              >
                {deleting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={20} color="#fff" />
                    <Text style={styles.deleteButtonText}>
                      Permanently Delete Account
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.cancelButton, { borderColor: colors.border }]}
                onPress={() => router.back()}
                disabled={deleting}
              >
                <Text style={[styles.cancelButtonText, { color: colors.textDark }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </>
          )}

          {isOccupied && (
            <TouchableOpacity
              style={[styles.backActionButton, { backgroundColor: colors.primary }]}
              onPress={() => router.back()}
            >
              <Text style={styles.backActionButtonText}>Go Back</Text>
            </TouchableOpacity>
          )}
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
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: "500",
  },
  warningCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    gap: 12,
  },
  warningTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 4,
  },
  warningText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 12,
    padding: 14,
    marginBottom: 24,
    gap: 12,
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 4,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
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
  statusCard: {
    borderRadius: 12,
    padding: 16,
  },
  statusItem: {
    paddingVertical: 12,
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
  },
  statusValue: {
    fontSize: 15,
    fontWeight: "700",
  },
  statusDivider: {
    height: 1,
  },
  consequenceCard: {
    borderRadius: 12,
    padding: 16,
  },
  consequenceItem: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  consequenceTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 2,
  },
  consequenceText: {
    fontSize: 12,
    lineHeight: 16,
  },
  consequenceSpacer: {
    height: 16,
  },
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
  deleteButtonText: {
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
  backActionButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 30,
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  backActionButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
});
