/**
 * @fileoverview Landlord Requests & Applications screen (`/(super_admin)/Applications`).
 * Allows landlords to filter requests across real backend lifecycle states
 * (Pending, Offered, Accepted, Paid, Rejected, Expired, Cancelled), search by
 * tenant or property, contact applicants, and open detailed review/profile views.
 */

import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Linking,
  Platform,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getLandlordApplications } from "../../lib/api";
import { showAlert } from "../../lib/dialogs";

const FILTER_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING", label: "Pending" },
  { key: "OFFERED", label: "Offered" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PAID", label: "Paid" },
  { key: "REJECTED", label: "Rejected" },
  { key: "EXPIRED", label: "Expired" },
  { key: "CANCELLED", label: "Cancelled" },
];

function getStatusStyle(status) {
  switch ((status || "").toUpperCase()) {
    case "PAID":
      return { bg: "#10b98120", text: "#10b981", label: "Paid (Active)" };
    case "ACCEPTED":
      return { bg: "#0d948820", text: "#0d9488", label: "Accepted" };
    case "OFFERED":
      return { bg: "#3b82f620", text: "#3b82f6", label: "Offered" };
    case "REJECTED":
      return { bg: "#ef444420", text: "#ef4444", label: "Denied" };
    case "EXPIRED":
      return { bg: "#6b728020", text: "#6b7280", label: "Expired" };
    case "CANCELLED":
      return { bg: "#6b728020", text: "#6b7280", label: "Cancelled" };
    default:
      return { bg: "#f59e0b20", text: "#f59e0b", label: "Pending" };
  }
}

export default function Applications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchApplications = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const res = await getLandlordApplications();
      const raw = res?.data?.results || res?.data || [];
      const mappedData = (Array.isArray(raw) ? raw : []).map((app) => ({
        ...app,
        tenant_name: app.applicant?.name || app.applicant?.email || "Unknown Tenant",
        tenant_email: app.applicant?.email || "",
        tenant_phone: app.applicant?.phone || "",
        hostel_name: app.hostel_name || app.block || "Unknown Hostel",
        applied_date: app.created_at
          ? new Date(app.created_at).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })
          : "N/A",
      }));
      setApplications(mappedData);
    } catch (e) {
      console.error("Failed to load applications:", e);
      showAlert("Error", "Failed to load tenant requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  useFocusEffect(
    useCallback(() => {
      fetchApplications(true);
    }, [fetchApplications])
  );

  const statusCounts = useMemo(() => {
    const counts = { ALL: applications.length };
    applications.forEach((app) => {
      const st = (app.status || "PENDING").toUpperCase();
      counts[st] = (counts[st] || 0) + 1;
    });
    return counts;
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      const statusMatch =
        activeFilter === "ALL" ||
        (app.status || "").toUpperCase() === activeFilter;
      if (!statusMatch) return false;
      if (!q) return true;
      return (
        app.tenant_name.toLowerCase().includes(q) ||
        app.tenant_email.toLowerCase().includes(q) ||
        app.hostel_name.toLowerCase().includes(q)
      );
    });
  }, [applications, activeFilter, searchQuery]);

  const openContact = async (url, label) => {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.open(url, "_self");
        return;
      }
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        showAlert("Unavailable", `Cannot open ${label} on this device.`);
      }
    } catch {
      showAlert("Error", `Unable to launch ${label}.`);
    }
  };

  const renderApplicationCard = ({ item }) => {
    const statusStyle = getStatusStyle(item.status);

    return (
      <TouchableOpacity
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        onPress={() =>
          router.push(`/(super_admin)/ApplicationDetails?id=${item.id}`)
        }
        activeOpacity={0.75}
      >
        <View style={styles.cardHeader}>
          <View style={styles.tenantInfo}>
            <Text style={[styles.tenantName, { color: colors.textDark }]}>
              {item.tenant_name}
            </Text>
            <Text style={[styles.hostelName, { color: colors.textMuted }]}>
              {item.hostel_name}
              {item.bedspace_price ? ` • K ${item.bedspace_price}/mo` : ""}
            </Text>
          </View>
          <View
            style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}
          >
            <Text style={[styles.statusText, { color: statusStyle.text }]}>
              {statusStyle.label}
            </Text>
          </View>
        </View>

        <View style={styles.detailsGrid}>
          <View style={styles.detailItem}>
            <View
              style={[
                styles.iconBox,
                { backgroundColor: colors.primary + "12" },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={15}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.detailText, { color: colors.textDark }]}>
              Applied {item.applied_date}
            </Text>
          </View>

          {item.tenant_phone ? (
            <View style={styles.detailItem}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: colors.primary + "12" },
                ]}
              >
                <Ionicons
                  name="call-outline"
                  size={15}
                  color={colors.primary}
                />
              </View>
              <Text style={[styles.detailText, { color: colors.textDark }]}>
                {item.tenant_phone}
              </Text>
            </View>
          ) : null}

          {item.contract_start_date && item.contract_end_date ? (
            <View style={styles.detailItem}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: "#10b98118" },
                ]}
              >
                <Ionicons
                  name="document-text-outline"
                  size={15}
                  color="#10b981"
                />
              </View>
              <Text style={[styles.detailText, { color: colors.textDark }]}>
                Lease: {item.contract_start_date} → {item.contract_end_date}
              </Text>
            </View>
          ) : item.accept_deadline && (item.status || "").toUpperCase() === "OFFERED" ? (
            <View style={styles.detailItem}>
              <View
                style={[
                  styles.iconBox,
                  { backgroundColor: "#3b82f618" },
                ]}
              >
                <Ionicons
                  name="hourglass-outline"
                  size={15}
                  color="#3b82f6"
                />
              </View>
              <Text style={[styles.detailText, { color: colors.textDark }]}>
                Offer expires {item.accept_deadline}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.quickContactRow}>
            {item.tenant_phone ? (
              <TouchableOpacity
                style={[
                  styles.contactChip,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() =>
                  openContact(`tel:${item.tenant_phone}`, "phone dialer")
                }
              >
                <Ionicons name="call" size={14} color={colors.primary} />
                <Text style={[styles.contactChipText, { color: colors.textDark }]}>
                  Call
                </Text>
              </TouchableOpacity>
            ) : null}
            {item.tenant_email ? (
              <TouchableOpacity
                style={[
                  styles.contactChip,
                  {
                    backgroundColor: colors.inputBackground,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() =>
                  openContact(`mailto:${item.tenant_email}`, "email client")
                }
              >
                <Ionicons name="mail" size={14} color={colors.primary} />
                <Text style={[styles.contactChipText, { color: colors.textDark }]}>
                  Email
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <TouchableOpacity
            style={[styles.viewButton, { backgroundColor: colors.primary }]}
            onPress={() =>
              router.push(`/(super_admin)/ApplicationDetails?id=${item.id}`)
            }
          >
            <Text style={styles.viewButtonText}>
              {(item.status || "").toUpperCase() === "PENDING"
                ? "Review"
                : "View Profile & Details"}
            </Text>
            <Ionicons name="arrow-forward" size={15} color="#fff" />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <ResponsiveShell userType="super_admin">
      <View
        style={[
          styles.container,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
              Tenant Requests
            </Text>
            <Text style={[styles.headerTitle, { color: colors.textDark }]}>
              Applications
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.refreshBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => fetchApplications(true)}
          >
            <Ionicons name="reload" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrapper}>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.textDark }]}
              placeholder="Search by tenant name, email, or property..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Filter Tabs */}
        <View style={styles.filterWrapper}>
          <FlatList
            horizontal
            data={FILTER_TABS}
            keyExtractor={(item) => item.key}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterList}
            renderItem={({ item }) => {
              const count = statusCounts[item.key] || 0;
              const isSelected = activeFilter === item.key;
              return (
                <TouchableOpacity
                  onPress={() => setActiveFilter(item.key)}
                  style={[
                    styles.filterTab,
                    {
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterTabText,
                      { color: isSelected ? "#fff" : colors.textMuted },
                    ]}
                  >
                    {item.label} ({count})
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={filteredApplications}
            renderItem={renderApplicationCard}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => fetchApplications(true)}
                tintColor={colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="document-text-outline"
                  size={56}
                  color={colors.border}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No matching requests
                </Text>
              </View>
            }
          />
        )}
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
    paddingTop: 20,
    paddingBottom: 12,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  headerTitle: { fontSize: 28, fontWeight: "800" },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  searchWrapper: { paddingHorizontal: 20, marginBottom: 12 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterWrapper: { marginBottom: 14 },
  filterList: { paddingHorizontal: 20, gap: 8 },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterTabText: { fontSize: 13, fontWeight: "700" },
  listContent: { paddingHorizontal: 20, paddingBottom: 120 },
  card: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 12,
  },
  tenantInfo: { flex: 1 },
  tenantName: { fontSize: 17, fontWeight: "800", marginBottom: 2 },
  hostelName: { fontSize: 13, fontWeight: "600" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  detailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 16,
  },
  detailItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  detailText: { fontSize: 13, fontWeight: "600" },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  quickContactRow: { flexDirection: "row", gap: 8 },
  contactChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  contactChipText: { fontSize: 12, fontWeight: "700" },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
  },
  viewButtonText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyContainer: { alignItems: "center", marginTop: 70 },
  emptyText: { marginTop: 14, fontSize: 15, fontWeight: "600" },
});
