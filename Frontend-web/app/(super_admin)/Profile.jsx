// app/(super_admin)/Profile.jsx
import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, ActivityIndicator, Alert, Image, Modal, RefreshControl } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getProfile, getMyHostelBlocks, getLandlordApplications } from "../../lib/api";
import { showConfirm } from "../../lib/dialogs";

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDarkMode, toggleTheme } = useTheme();
  const { logout } = useAuth();

  // State
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [profileData, setProfileData] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ hostels: 0, approved: 0, pending: 0 });
  
  const [fullScreenImageVisible, setFullScreenImageVisible] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [profileRes, hostelRes, appsRes] = await Promise.all([
        getProfile().catch(() => null),
        getMyHostelBlocks({ limit: 100 }).catch(() => ({ data: [] })),
        getLandlordApplications().catch(() => ({ data: [] })),
      ]);

      // Profile
      setProfileData(profileRes?.data || null);

      // Hostels
      const hostelsData = hostelRes?.data?.results || hostelRes?.data || [];
      const hostelsCount = Array.isArray(hostelsData) ? hostelsData.length : 0;

      // Applications
      const appsData = appsRes?.data?.results || appsRes?.data || [];
      const list = Array.isArray(appsData) ? appsData : [];
      const approved = list.filter((a) =>
        ["OFFERED", "ACCEPTED", "PAID"].includes((a.status || "").toUpperCase())
      ).length;
      const pending = list.filter((a) => (a.status || "").toUpperCase() === "PENDING").length;
      setStats({ hostels: hostelsCount, approved, pending });
    } catch (e) {
      setError("Unable to load profile. Pull to refresh.");
    } finally {
      setLoading(false);
      if (refreshing) setRefreshing(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      loadData();
    }, [])
  );

  const onRefresh = React.useCallback(() => {
    setRefreshing(true);
    loadData();
  }, []);

  const handleLogout = () => {
    showConfirm(
      "Confirm Logout",
      "Are you sure you want to logout?",
      async () => {
        try {
          await logout();
        } catch (_) {}
        router.replace("/Login");
      },
      { confirmText: "Logout", cancelText: "Cancel", destructive: true }
    );
  };

  const settingsItems = [
    {
      id: "personal",
      title: "Personal Details",
      subtitle: "Update your name and contact info",
      type: "chevron",
      icon: "person-outline",
      action: () => router.push("/(super_admin)/PersonalDetails"),
    },
    {
      id: "business",
      title: "Business Details",
      subtitle: "Manage your hostel information",
      type: "chevron",
      icon: "business-outline",
      action: () => router.push("/(super_admin)/Hostels"),
    },
    {
      id: "notifications",
      title: "Notification preferences",
      subtitle: "Manage in-app and email notifications",
      type: "chevron",
      icon: "notifications-outline",
      action: () => router.push("/(super_admin)/NotificationPreferences"),
    },
    {
      id: "caretaker",
      title: "Caretaker dashboard",
      subtitle: "Manage rooms, maintenance, and resident announcements",
      type: "chevron",
      icon: "build-outline",
      action: () => router.push("/(admin)/AdminHome"),
    },
    {
      id: "darkMode",
      title: "Dark Mode",
      subtitle: "Switch theme appearance",
      type: "toggle",
      icon: isDarkMode ? "moon-outline" : "sunny-outline",
      value: isDarkMode,
      action: toggleTheme,
    },
  ];

  const supportItems = [
    { id: "help", title: "Help Center", icon: "help-circle-outline", action: () => router.push("/(super_admin)/HelpCenter") },
    { id: "privacy", title: "Privacy & Security", icon: "shield-checkmark-outline", action: () => router.push("/(super_admin)/PrivacySecurity") },
  ];

  const renderSettingsItem = (item) => (
    <TouchableOpacity
      key={item.id}
      style={[styles.settingsItem, { backgroundColor: colors.card }]}
      onPress={() => item.type !== "toggle" && item.action()}
      activeOpacity={item.type === "toggle" ? 1 : 0.7}
    >
      <View style={[styles.itemIconContainer, { backgroundColor: colors.primary + '15' }]}>
         <Ionicons name={item.icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.settingsItemLeft}>
        <Text style={[styles.settingsTitle, { color: colors.textDark }]}>{item.title}</Text>
        <Text style={[styles.settingsSubtitle, { color: colors.textMuted }]} numberOfLines={1}>{item.subtitle}</Text>
      </View>
      <View style={styles.settingsItemRight}>
        {item.type === "toggle" ? (
          <Switch
            value={item.value}
            onValueChange={item.action}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={isDarkMode ? colors.inputBackground : "#fff"}
          />
        ) : (
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        )}
      </View>
    </TouchableOpacity>
  );

  const displayName = profileData?.name || profileData?.full_name || "User";
  const businessName = profileData?.businessName || profileData?.company || profileData?.hostel_name || "";
  const profilePictureUri = profileData?.profile_picture || null;

  return (
    <ResponsiveShell userType="super_admin">
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background }]}>
        <Text style={[styles.headerTitle, { color: colors.textDark }]}>Profile</Text>
        <TouchableOpacity style={styles.settingsButton} accessibilityLabel="Notification preferences" onPress={() => router.push("/(super_admin)/NotificationPreferences")}>
          <Ionicons name="cog-outline" size={24} color={colors.textDark} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom, paddingHorizontal: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.card}
          />
        }
      >
        {loading && (
          <View style={{ alignItems: 'center', marginVertical: 16 }}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ color: colors.textMuted, marginTop: 8 }}>Loading profile...</Text>
          </View>
        )}
        {error ? (
          <Text style={{ color: '#ef4444', textAlign: 'center', marginBottom: 12 }}>{error}</Text>
        ) : null}
        {/* Profile Header Card */}
        <View style={[styles.profileHeaderCard, { backgroundColor: colors.card }]}>
          <View style={styles.profileHeaderContent}>
            <View style={[styles.avatarContainer, { backgroundColor: colors.primary }]}>
              {profilePictureUri ? (
                <TouchableOpacity onPress={() => setFullScreenImageVisible(true)}>
                  <Image source={{ uri: profilePictureUri }} style={styles.profileImage} />
                </TouchableOpacity>
              ) : (
                <Text style={styles.avatarInitial}>{displayName[0]?.toUpperCase() || "U"}</Text>
              )}
            </View>
            <View style={styles.profileInfo}>
              <Text style={[styles.profileName, { color: colors.textDark }]}>{displayName}</Text>
              {!!businessName && (
                <View style={[styles.businessBadge, { backgroundColor: colors.primary + "15" }]}>
                  <Text style={[styles.profileStatus, { color: colors.primary, fontWeight: '700' }]}>
                    {businessName}
                  </Text>
                </View>
              )}
              <Text style={[styles.profileStatus, { color: colors.textMuted, marginTop: 4 }]}>{profileData?.email || ""}</Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.editProfileButton, { backgroundColor: colors.inputBackground }]}
            accessibilityRole="button"
            onPress={() => router.push("/(super_admin)/PersonalDetails")}
          >
            <Ionicons name="create-outline" size={16} color={colors.primary} />
            <Text style={[styles.editProfileButtonText, { color: colors.primary }]}>Edit Profile</Text>
          </TouchableOpacity>
        </View>
        {/* Live Stats Row */}
        <View style={styles.statsRow}>
          <View style={[styles.miniStat, { backgroundColor: colors.card }]}>
            <Text style={[styles.statValue, { color: colors.textDark }]}>{stats.hostels}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Hostels</Text>
          </View>
          <View style={[styles.miniStat, { backgroundColor: colors.card }]}>
            <Text style={[styles.statValue, { color: colors.textDark }]}>{stats.approved}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Approved</Text>
          </View>
          <View style={[styles.miniStat, { backgroundColor: colors.card }]}>
            <Text style={[styles.statValue, { color: colors.textDark }]}>{stats.pending}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Pending</Text>
          </View>
        </View>

        {/* Settings Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Account Settings</Text>
          <View style={styles.listGap}>{settingsItems.map(renderSettingsItem)}</View>
        </View>

        {/* Support Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Support & Legal</Text>
          <View style={styles.listGap}>
            {supportItems.map((item) => (
              <TouchableOpacity key={item.id} style={[styles.supportItem, { backgroundColor: colors.card }]} onPress={item.action}>
                <View style={styles.supportItemLeft}>
                  <View style={[styles.itemIconContainer, { backgroundColor: colors.inputBackground }]}>
                    <Ionicons name={item.icon} size={20} color={colors.textDark} />
                  </View>
                  <Text style={[styles.supportText, { color: colors.textDark }]}>{item.title}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#fff" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

        <View style={styles.versionContainer}>
          <Text style={[styles.versionText, { color: colors.textMuted }]}>Hostel Management System v1.0.0</Text>
          <Text style={[styles.copyrightText, { color: colors.textMuted }]}>© 2025 GladTidings Software Ltd. All rights reserved.</Text>
        </View>
      </ScrollView>


      </View>
    </ResponsiveShell>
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
  headerTitle: { fontSize: 26, fontWeight: "800", letterSpacing: -0.5 },
  settingsButton: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  scrollView: { flex: 1 },
  profileHeaderCard: {
    marginBottom: 20,
    borderRadius: 20,
    padding: 20,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    gap: 16,
  },
  profileHeaderContent: { flexDirection: "row", alignItems: "center" },
  avatarContainer: { width: 70, height: 70, borderRadius: 35, justifyContent: "center", alignItems: "center", marginRight: 16 },
  avatarInitial: { fontSize: 24, fontWeight: "700", color: '#fff' },
  profileImage: { width: 70, height: 70, borderRadius: 35 },
  profileInfo: { flex: 1 },
  profileName: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  businessBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  profileStatus: { fontSize: 13 },
  editProfileButton: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, alignSelf: "flex-start", gap: 4 },
  editProfileButtonText: { fontSize: 14, fontWeight: "700" },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  miniStat: { flex: 1, padding: 12, borderRadius: 16, alignItems: 'center', elevation: 1 },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 12, paddingHorizontal: 4 },
  listGap: { gap: 10 },
  settingsItem: { flexDirection: "row", alignItems: "center", borderRadius: 16, padding: 16, elevation: 2, shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4 },
  itemIconContainer: { width: 40, height: 40, borderRadius: 12, justifyContent: "center", alignItems: "center", marginRight: 12 },
  settingsItemLeft: { flex: 1 },
  settingsTitle: { fontSize: 16, fontWeight: "700" },
  settingsSubtitle: { fontSize: 12 },
  supportItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderRadius: 16, padding: 16, elevation: 2 },
  supportItemLeft: { flexDirection: "row", alignItems: "center", flex: 1 },
  supportText: { fontSize: 16, fontWeight: "700", marginLeft: 12 },
  logoutButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 16, padding: 18, backgroundColor: "#ef4444", gap: 8, elevation: 4, shadowColor: "#ef4444", shadowOpacity: 0.3, shadowRadius: 8 },
  logoutText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  versionContainer: { alignItems: "center", paddingVertical: 20 },
  versionText: { fontSize: 13, fontWeight: "500" },
});