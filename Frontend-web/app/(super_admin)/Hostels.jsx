/**
 * @fileoverview Landlord Properties list screen (`/(super_admin)/Hostels`).
 * Displays all hostel blocks owned by the landlord with Vacant / Partially Occupied /
 * Fully Occupied badges, occupancy filters, and quick View, Edit, and Delete actions.
 */

import React, { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ImageBackground,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getMyHostelBlocks, deleteHostelBlock } from "../../lib/api";
import { showAlert, showConfirm } from "../../lib/dialogs";

function getOccupancyMeta(total, available, occupied) {
  if (!total) {
    return { label: "No bookable beds", bg: "#64748b55", text: "#e2e8f0" };
  }
  if (total > 0 && available === 0) {
    return { label: occupied >= total ? "Fully occupied" : "No vacancies", bg: "#ef444433", text: "#fca5a5" };
  }
  if (occupied > 0) {
    return { label: "Partially Occupied", bg: "#f59e0b33", text: "#fcd34d" };
  }
  return { label: "Vacant", bg: "#10b98133", text: "#6ee7b7" };
}

export default function Hostels() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterMode, setFilterMode] = useState("all"); // all | vacant | occupied

  const fetchHostels = useCallback(async (quiet = false) => {
    try {
      const res = await getMyHostelBlocks();
      const raw = res?.data?.results || res?.data || [];
      setHostels(Array.isArray(raw) ? raw : []);
    } catch (e) {
      if (!quiet) {
        console.error("Error loading hostels:", e);
        showAlert("Error", "Failed to load your properties.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchHostels();
    }, [fetchHostels])
  );

  useAvailabilityRefresh(() => fetchHostels(true), !loading);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchHostels();
  }, [fetchHostels]);

  const handleDeleteProperty = (item) => {
    const occupied = item.occupied_bedspaces ?? Math.max(0, (item.total_bedspaces || 0) - (item.available_bedspaces || 0));
    if (occupied > 0) {
      showAlert(
        "Cannot Delete Occupied Property",
        `${item.name} currently has ${occupied} occupied bedspace(s). Resolve active tenancies before deleting.`
      );
      return;
    }

    showConfirm(
      "Delete Property",
      `Are you sure you want to permanently delete "${item.name}"? This cannot be undone.`,
      async () => {
        try {
          await deleteHostelBlock(item.id);
          setHostels((prev) => prev.filter((h) => h.id !== item.id));
          showAlert("Deleted", `"${item.name}" has been removed.`);
        } catch (err) {
          const msg =
            err?.response?.data?.detail ||
            "Could not delete this property. Ensure it has no active tenancies.";
          showAlert("Delete Blocked", msg);
        }
      },
      { confirmText: "Delete", cancelText: "Cancel", destructive: true }
    );
  };

  const filteredHostels = useMemo(() => {
    return hostels.filter((item) => {
      const total = item.total_bedspaces || 0;
      const available = item.available_bedspaces ?? 0;
      const occupied = item.occupied_bedspaces ?? Math.max(0, total - available);
      if (filterMode === "vacant") return available > 0;
      if (filterMode === "occupied") return occupied > 0;
      return true;
    });
  }, [hostels, filterMode]);

  const renderHostelCard = ({ item }) => {
    const totalBedspaces = item.total_bedspaces || item.bedspace_count || 0;
    const availableBedspaces = item.available_bedspaces ?? 0;
    const occupiedBedspaces =
      item.occupied_bedspaces ?? Math.max(0, totalBedspaces - availableBedspaces);
    const occMeta = getOccupancyMeta(
      totalBedspaces,
      availableBedspaces,
      occupiedBedspaces
    );
    const firstImage =
      Array.isArray(item.hostel_images) && item.hostel_images.length > 0
        ? item.hostel_images[0]
        : null;

    const cardContent = (
      <LinearGradient
        colors={["rgba(0,0,0,0.45)", "rgba(0,0,0,0.92)"]}
        style={styles.cardGradient}
      >
        {/* Top Row: Occupancy Status + Quick Edit / Delete */}
        <View style={styles.cardTopRow}>
          <View style={[styles.statusBadge, { backgroundColor: occMeta.bg }]}>
            <Text style={[styles.statusText, { color: occMeta.text }]}>
              {occMeta.label}
            </Text>
          </View>

          <View style={styles.quickActions}>
            <TouchableOpacity
              style={styles.quickBtn}
              onPress={(event) => {
                event.stopPropagation();
                router.push({ pathname: "/RoomAssignments", params: { hostelId: item.id } });
              }}
              accessibilityLabel={"Manage rooms and beds for " + item.name}
            >
              <Ionicons name="bed-outline" size={16} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickBtn}
              onPress={() =>
                router.push(`/(super_admin)/EditHostel?id=${item.id}`)
              }
              accessibilityLabel={`Edit ${item.name}`}
            >
              <Ionicons name="pencil" size={16} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.quickBtn, { backgroundColor: "rgba(239,68,68,0.75)" }]}
              onPress={() => handleDeleteProperty(item)}
              accessibilityLabel={`Delete ${item.name}`}
            >
              <Ionicons name="trash-outline" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Bottom Content */}
        <View style={styles.cardBottomContent}>
          <View style={styles.cardTitleSection}>
            <View style={styles.cardTitleLeft}>
              <Text style={styles.hostelName}>{item.name}</Text>
              <View style={styles.locationRow}>
                <Ionicons name="location-sharp" size={13} color="#ddd" />
                <Text style={styles.hostelLocation} numberOfLines={1}>
                  {item.location || "No location set"}
                </Text>
              </View>
            </View>
            <View style={styles.occupancyBadge}>
              <Ionicons name="people" size={14} color="#fff" />
              <Text style={styles.occupancyText}>
                {occupiedBedspaces}/{totalBedspaces}
              </Text>
            </View>
          </View>

          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Ionicons name="grid-outline" size={18} color="#fff" />
              <Text style={styles.statValue}>{item.room_count || 0}</Text>
              <Text style={styles.statLabel}>Rooms</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="bed-outline" size={18} color="#fff" />
              <Text style={styles.statValue}>{totalBedspaces}</Text>
              <Text style={styles.statLabel}>Total Beds</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color="#10b981"
              />
              <Text style={styles.statValue}>{availableBedspaces}</Text>
              <Text style={styles.statLabel}>Vacant</Text>
            </View>
            <View style={styles.statCard}>
              <Ionicons name="cash-outline" size={18} color="#fbbf24" />
              <Text style={styles.statValue}>
                K {item.bedspace_price || item.price || "0"}
              </Text>
              <Text style={styles.statLabel}>Price/Mo</Text>
            </View>
          </View>
        </View>
      </LinearGradient>
    );

    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() =>
          router.push(`/(super_admin)/HostelDetails?id=${item.id}`)
        }
      >
        {firstImage ? (
          <ImageBackground
            source={{ uri: firstImage }}
            style={[styles.card, { overflow: "hidden" }]}
            imageStyle={{ borderRadius: 24 }}
          >
            {cardContent}
          </ImageBackground>
        ) : (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            {cardContent}
          </View>
        )}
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
              Properties
            </Text>
            <Text style={[styles.headerTitle, { color: colors.textDark }]}>
              My Hostels ({hostels.length})
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.addBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push("/(super_admin)/AddHostel")}
          >
            <Ionicons name="add" size={24} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Occupancy Filter Pills */}
        <View style={styles.filterRow}>
          {[
            { key: "all", label: "All" },
            { key: "vacant", label: "Has vacancies" },
            { key: "occupied", label: "Occupied" },
          ].map((tab) => {
            const active = filterMode === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setFilterMode(tab.key)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? "#fff" : colors.textMuted },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={filteredHostels}
            renderItem={renderHostelCard}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="business-outline"
                  size={60}
                  color={colors.border}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {filterMode === "all"
                    ? "No properties registered yet"
                    : `No ${filterMode} properties found`}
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
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterChipText: { fontSize: 13, fontWeight: "700" },
  listContent: { paddingHorizontal: 20, paddingBottom: 120 },
  card: {
    height: 295,
    borderRadius: 24,
    marginBottom: 16,
    overflow: "hidden",
  },
  cardGradient: {
    flex: 1,
    padding: 16,
    justifyContent: "space-between",
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  quickActions: { flexDirection: "row", gap: 8 },
  quickBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  cardBottomContent: { gap: 8 },
  cardTitleSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  cardTitleLeft: { flex: 1, gap: 4 },
  hostelName: { fontSize: 22, fontWeight: "800", color: "#fff" },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  hostelLocation: { fontSize: 13, color: "#ddd", flex: 1 },
  occupancyBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 4,
  },
  occupancyText: { fontSize: 13, fontWeight: "800", color: "#fff" },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  statCard: {
    width: "48%",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 10,
    padding: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  statValue: { fontSize: 14, fontWeight: "800", color: "#fff", marginTop: 2 },
  statLabel: { fontSize: 10, color: "#ddd", marginTop: 1, fontWeight: "600" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  emptyContainer: { alignItems: "center", marginTop: 90 },
  emptyText: { marginTop: 16, fontSize: 16, fontWeight: "500" },
});
