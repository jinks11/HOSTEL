/*
Overview:
- Tenant profile/settings screen.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Manages user account info and preferences; routed via Expo Router.
*/

// app/Profile.jsx
import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, ActivityIndicator, Alert, Image, Modal, RefreshControl } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import BottomNav from "../../components/BottomNav";
import { enableDevicePush } from "../../services/push";
import { unregisterPushDevice } from "../../services/api";
import QuickSettingsModal from "../../components/QuickSettingsModal";
import { getNotificationPreferences, updateNotificationPreferences, getProfile, changePassword, logoutRequest } from "../../services/api";

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDarkMode, toggleTheme } = useTheme();

  // Preference states
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [emailUpdates, setEmailUpdates] = useState(true);
  const [dataSync, setDataSync] = useState(true);
  
  // Quick settings modal state
  const [quickSettingsVisible, setQuickSettingsVisible] = useState(false);
  const [fullScreenImageVisible, setFullScreenImageVisible] = useState(false);

  // Profile data state
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  // Fetch profile data on mount and when screen is focused
  useFocusEffect(
    React.useCallback(() => {
      fetchProfileData();
    }, [])
  );

  const fetchProfileData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [res, prefs] = await Promise.all([getProfile(), getNotificationPreferences()]);
      setNotificationsEnabled(prefs.data.in_app_notifications);
      setEmailUpdates(prefs.data.email_notifications);
      console.log("Profile data:", res.data);
      setProfileData(res.data);
    } catch (err) {
      console.error("Error fetching profile:", err);
      setError(err.message || "Failed to load profile");
      Alert.alert("Error", "Failed to load profile data. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchProfileData().finally(() => setRefreshing(false));
  };

  const handleLogout = async () => {
    Alert.alert(
      "Confirm Logout",
      "Are you sure you want to logout?",
      [
        { text: "Cancel", onPress: () => {} },
        {
          text: "Logout",
          onPress: async () => {
            try {
              await logoutRequest();
              router.replace("/Login");
            } catch (err) {
              console.error("Logout error:", err);
              // Still navigate to login even if logout request fails
              router.replace("/Login");
            }
          },
          style: "destructive",
        },
      ]
    );
  };

  const savePreference = async (field, value, setter) => {
    try {
      const response = await updateNotificationPreferences({ [field]: value });
      setter(response.data[field]);
    } catch {
      setError("Could not save your notification preferences.");
    }
  };

  const handleQuickSettingChange = (settingId, value) => {
    switch (settingId) {
      case "notifications":
        savePreference("in_app_notifications", value, setNotificationsEnabled);
        break;
      case "emailUpdates":
        savePreference("email_notifications", value, setEmailUpdates);
        break;
      case "isDarkMode":
        toggleTheme();
        break;
    }
  };

  const personalInfoItems = [
    {
      id: "name",
      title: "Full Name",
      value: profileData?.name || profileData?.first_name || "N/A",
    },
    {
      id: "email",
      title: "Email Address",
      value: profileData?.email || "N/A",
    },
    {
      id: "phone",
      title: "Phone Number",
      value: profileData?.phone || "N/A",
    },
    {
      id: "university",
      title: "University",
      value: profileData?.university || "N/A",
    },
  ];

  const settingsItems = [
    { id: "device", title: "Android device alerts", subtitle: "Manage alerts when the app is closed",
      type: "chevron", icon: "notifications-outline",
      action: () => Alert.alert("Device alerts", "Choose how to receive updates on this device.", [
        { text: "Cancel", style: "cancel" },
        { text: "Turn off", onPress: () => unregisterPushDevice().then(() => Alert.alert("Device alerts off")).catch(() => Alert.alert("Could not update device alerts")) },
        { text: "Turn on", onPress: () => enableDevicePush().then(() => Alert.alert("Device alerts on")).catch(e => Alert.alert("Device alerts", e.response?.data?.detail || e.message)) },
      ]) },
    { id: "history", title: "Payment history", type: "chevron", icon: "receipt-outline",
      action: () => router.push("/(tenant)/PaymentHistory") },
    {
      id: "notifications",
      title: "In-app notifications",
      subtitle: "Show rent and hostel updates in your inbox",
      type: "toggle",
      icon: "notifications-outline",
      value: notificationsEnabled,
      action: () => handleQuickSettingChange("notifications", !notificationsEnabled),
    },
    {
      id: "darkMode",
      title: "Dark Mode",
      subtitle: "Switch between light and dark themes",
      type: "toggle",
      icon: isDarkMode ? "moon-outline" : "sunny-outline",
      value: isDarkMode,
      action: toggleTheme,
    },
    {
      id: "emailUpdates",
      title: "Email Updates",
      subtitle: "Receive hostel updates by email",
      type: "toggle",
      icon: "mail-outline",
      value: emailUpdates,
      action: () => handleQuickSettingChange("emailUpdates", !emailUpdates),
    },
  ];

  const supportItems = [
    {
      id: "contact",
      title: "Contact Support",
      icon: "chatbubble-outline",
      action: () => console.log("Contact Support"),
    },
    {
      id: "about",
      title: "About HMS",
      icon: "information-circle-outline",
      action: () => console.log("About"),
    },
  ];

  // --- Render Helpers ---

  const renderPersonalInfoItem = (item) => (
    <View key={item.id} style={[styles.infoItem, { borderBottomColor: colors.border }]}>
      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{item.title}</Text>
      <Text style={[styles.infoValue, { color: colors.textDark }]}>{item.value}</Text>
    </View>
  );

  const renderSettingsItem = (item) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.settingsItem, { backgroundColor: colors.card }]}
      onPress={() => {
        if (item.type !== "toggle") item.action();
      }}
      activeOpacity={item.type === "toggle" ? 1 : 0.7}
    >
      <View style={[styles.itemIconContainer, { backgroundColor: colors.primary + '15' }]}>
         <Ionicons name={item.icon} size={20} color={colors.primary} />
      </View>
      
      <View style={styles.settingsItemLeft}>
        <Text
          style={[
            styles.settingsTitle,
            { color: item.disabled ? colors.textMuted : colors.textDark },
          ]}
        >
          {item.title}
        </Text>
        <Text
          style={[
            styles.settingsSubtitle,
            { color: colors.textMuted },
          ]}
          numberOfLines={2}
        >
          {item.subtitle}
        </Text>
      </View>
      
      <View style={styles.settingsItemRight}>
        {item.type === "toggle" ? (
          <Switch
            value={item.value}
            onValueChange={item.action}
            // Use dynamic colors for switch
            trackColor={{
              false: colors.border,
              true: item.disabled ? colors.border : colors.primary,
            }}
            thumbColor={
              item.disabled
                ? colors.textMuted
                : isDarkMode
                ? colors.inputBackground
                : "#fff"
            }
            disabled={item.disabled}
          />
        ) : (
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        )}
      </View>
    </TouchableOpacity>
  );

  const renderSupportItem = (item) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.supportItem, { backgroundColor: colors.card }]}
      onPress={item.action}
      activeOpacity={0.7}
    >
      <View style={styles.supportItemLeft}>
        <View style={[styles.itemIconContainer, { backgroundColor: colors.inputBackground }]}>
          <Ionicons name={item.icon} size={20} color={colors.textDark} />
        </View>
        <Text style={[styles.supportText, { color: colors.textDark }]}>{item.title}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </TouchableOpacity>
  );

  return (
    // Apply dynamic background color
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      {/* Show loading indicator while fetching data */}
      {loading && (
        <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading profile...</Text>
        </View>
      )}

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <Text style={[styles.headerTitle, { color: colors.textDark }]}>Profile</Text>
        <TouchableOpacity 
          style={styles.settingsButton} 
          onPress={() => setQuickSettingsVisible(true)}
        >
          <Ionicons name="cog-outline" size={24} color={colors.textDark} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom, paddingHorizontal: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        {/* Profile Header Card */}
        {!loading && profileData && (
        <View style={[styles.profileHeaderCard, { backgroundColor: colors.card }]}>
          <View style={styles.profileHeaderContent}>
            <View style={[styles.avatarContainer, { backgroundColor: colors.primary }]}>
              {/* Show profile image if available, otherwise show initials */}
              {profileData?.profile_picture ? (
                <TouchableOpacity
                  style={styles.profileImageTouchable}
                  onPress={() => setFullScreenImageVisible(true)}
                >
                  <Image
                    source={{ uri: profileData.profile_picture }}
                    style={styles.profileImage}
                  />
                </TouchableOpacity>
              ) : (
                <Text style={styles.avatarInitial}>
                  {(profileData?.name || profileData?.first_name || "U").charAt(0).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={styles.profileInfo}>
              <Text style={[styles.profileName, { color: colors.textDark }]}>
                {profileData?.name || `${profileData?.first_name || ""} ${profileData?.last_name || ""}`.trim() || "User"}
              </Text>
              <Text style={[styles.profileStatus, { color: colors.textMuted }]}>
                Tenant
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.editProfileButton, { backgroundColor: colors.inputBackground }]}
            onPress={() => router.push("/EditProfile")}
          >
            <Ionicons name="create-outline" size={16} color={colors.primary} />
            <Text style={[styles.editProfileButtonText, { color: colors.primary }]}>Edit Profile</Text>
          </TouchableOpacity>
        </View>
        )}

        {/* Personal Information */}
        {!loading && profileData && (
          <>
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Personal Information</Text>
              <View style={[styles.infoCard, { backgroundColor: colors.card }]}>
                {personalInfoItems.map(renderPersonalInfoItem)}
              </View>
            </View>

            {/* Settings/Preferences */}
            <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Preferences & App Settings</Text>
          <View style={styles.settingsList}>
            {settingsItems.map(renderSettingsItem)}
          </View>
        </View>

        {/* Support & Legal */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Support & Legal</Text>
          <View style={styles.supportList}>
            {supportItems.map(renderSupportItem)}
          </View>
        </View>

        {/* Account Actions */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Account Actions</Text>
          
          <TouchableOpacity
            style={[styles.accountButton, { backgroundColor: colors.card }]}
            onPress={() => router.push("/ChangePassword")}
            activeOpacity={0.7}
          >
            <Ionicons name="key-outline" size={20} color={colors.primary} />
            <Text style={[styles.accountButtonText, { color: colors.textDark }]}>Change Password</Text>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.accountButton, { backgroundColor: colors.card }]}
            onPress={() => router.push("/DeleteAccount")}
            activeOpacity={0.7}
          >
            <Ionicons name="trash-outline" size={20} color="#ef4444" />
            <Text style={[styles.accountButtonText, { color: "#ef4444" }]}>Delete Account</Text>
            <Ionicons name="chevron-forward" size={20} color="#ef4444" />
          </TouchableOpacity>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={[styles.logoutButton, { backgroundColor: "#ef4444" }]}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={20} color="#fff" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

        {/* App Version */}
        <View style={styles.versionContainer}>
          <Text style={[styles.versionText, { color: colors.textMuted }]}>Hostel Management System v1.0.0</Text>
          <Text style={[styles.copyrightText, { color: colors.textMuted }]}>© 2026 GladTidings Software Ltd. All rights reserved.</Text>
        </View>
          </>
        )}
      </ScrollView>

      <BottomNav />
      
      {/* Quick Settings Modal */}
      <QuickSettingsModal
        visible={quickSettingsVisible}
        onClose={() => setQuickSettingsVisible(false)}
        settings={{
          notificationsEnabled,
          emailUpdates,
          isDarkMode,
        }}
        onSettingChange={handleQuickSettingChange}
      />

      {/* Full-Screen Profile Picture Viewer */}
      <Modal
        visible={fullScreenImageVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullScreenImageVisible(false)}
      >
        <View style={styles.fullScreenImageContainer}>
          <TouchableOpacity
            style={styles.fullScreenCloseButton}
            onPress={() => setFullScreenImageVisible(false)}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {profileData?.profile_picture && (
            <Image
              source={{ uri: profileData.profile_picture }}
              style={styles.fullScreenImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 10,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: "500",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20, // Increased padding
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 26, // Larger title
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  settingsButton: {
    padding: 8,
    // Added modern button style
    width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center',
    // Using dynamic background color inline in component
  },
  scrollView: {
    flex: 1,
  },
  // Modern Profile Header Card
  profileHeaderCard: {
    marginBottom: 24,
    borderRadius: 20, // More rounded corners
    padding: 20,
    elevation: 3, // Add elevation for floating card effect
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    gap: 16,
  },
  profileHeaderContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarContainer: {
    width: 70, // Slightly smaller avatar
    height: 70,
    borderRadius: 35,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  avatarInitial: {
    fontSize: 24,
    fontWeight: "700",
    color: '#fff', // White text on primary background
  },
  profileImage: {
    width: 70,
    height: 70,
    borderRadius: 35,
  },
  profileImageTouchable: {
    width: 70,
    height: 70,
    borderRadius: 35,
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreenIconOverlay: {
    position: "absolute",
    width: "100%",
    height: "100%",
    borderRadius: 35,
    backgroundColor: "rgba(0, 0, 0, 0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreenImageContainer: {
    flex: 1,
    backgroundColor: "#000",
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreenImage: {
    width: "100%",
    height: "100%",
  },
  fullScreenCloseButton: {
    position: "absolute",
    top: 40,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 2,
  },
  profileStatus: {
    fontSize: 13,
  },
  editProfileButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    alignSelf: "flex-start",
    marginTop: 8,
    gap: 4,
  },
  editProfileButtonText: {
    fontSize: 14,
    fontWeight: "700",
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
  // Modernized Info Card
  infoCard: {
    borderRadius: 16, // Smoother corners
    paddingHorizontal: 20,
    paddingVertical: 8, // Adjust padding
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  infoItem: {
    paddingVertical: 12, // Reduced padding
    borderBottomWidth: 1,
    // borderBottomColor is handled inline
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 15,
    fontWeight: "700",
  },
  // Remove last border in list
  infoItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    // Add logic to hide last border (in component, not CSS)
  },
  
  // Settings and Support Lists (using gap for clean separation)
  settingsList: {
    gap: 10,
  },
  supportList: {
    gap: 10,
  },
  
  // Settings Item - Modern Look
  settingsItem: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    padding: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  itemIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  settingsItemLeft: {
    flex: 1,
  },
  settingsTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 2,
  },
  settingsSubtitle: {
    fontSize: 12,
  },
  settingsItemRight: {
    marginLeft: 12,
  },

  // Support Item - Reuses settings item styles
  supportItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderRadius: 16,
    padding: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  supportItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  supportText: {
    fontSize: 16,
    fontWeight: "700",
  },
  
  // Account Buttons
  accountButton: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    gap: 12,
  },
  accountButtonText: {
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  
  // Logout Button (more prominent)
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    padding: 18,
    marginBottom: 24,
    gap: 8,
    elevation: 4,
    shadowColor: "#ef4444",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  logoutText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  versionContainer: {
    alignItems: "center",
    paddingBottom: 16,
  },
  versionText: {
    fontSize: 13,
    fontWeight: "500",
    marginBottom: 4,
  },
  copyrightText: {
    fontSize: 11,
  },
});