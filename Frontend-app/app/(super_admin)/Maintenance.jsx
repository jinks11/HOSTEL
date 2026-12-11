/*
Overview:
- Super admin screen for scheduling and tracking maintenance tasks.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Shows maintenance requests, schedules, and actions; routed via Expo Router.
*/

// app/(super_admin)/Maintenance.jsx
import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import LandlordBottomNav from "../../components/LandlordBottomNav";
import { getLandlordDamageReports } from "../../services/api";

const filterTabs = ["All", "Pending", "In Progress", "Resolved"];
const priorityColors = {
  high: "#ef4444",
  medium: "#f59e0b",
  low: "#10b981",
};

export default function Maintenance() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [activeFilter, setActiveFilter] = useState("All");
  const [maintenanceRequests, setMaintenanceRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getLandlordDamageReports();
      const data = res?.data || [];
      setMaintenanceRequests(data);
    } catch (err) {
      console.error("Failed to load maintenance reports:", err);
      setError("Unable to load maintenance reports.");
      setMaintenanceRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const getStatusColor = (status) => {
    switch (status) {
      case "pending":
        return "#f59e0b";
      case "in_progress":
        return "#3b82f6";
      case "resolved":
        return "#10b981";
      default:
        return colors.textMuted;
    }
  };

  const getIssueIcon = (issueType) => {
    switch (issueType) {
      case "Plumbing":
        return "water-outline";
      case "Electrical":
        return "flash-outline";
      case "HVAC":
        return "snow-outline";
      case "General":
        return "construct-outline";
      default:
        return "build-outline";
    }
  };

  const renderRequestCard = ({ item }) => (
    <TouchableOpacity
      style={[styles.requestCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={() => router.push({
        pathname: "/(super_admin)/MaintenanceDetails",
        params: { requestId: item.id }
      })}
    >
      <View style={styles.requestHeader}>
        <View style={styles.requestInfo}>
          <View style={styles.tenantRow}>
            <Text style={[styles.tenantName, { color: colors.textDark }]}>{item.tenantName}</Text>
            <View style={[styles.priorityBadge, { backgroundColor: priorityColors[item.priority] + "20" }]}>
              <Text style={[styles.priorityText, { color: priorityColors[item.priority] }]}>
                {item.priority.toUpperCase()}
              </Text>
            </View>
          </View>
          <Text style={[styles.locationText, { color: colors.textMuted }]}>
            {item.hostelName} • {item.roomNumber}
          </Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: getStatusColor(item.status) + "20" }]}>
          <Text style={[styles.statusText, { color: getStatusColor(item.status) }]}>
            {item.status.replace("_", " ").split(" ").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ")}
          </Text>
        </View>
      </View>

      <View style={styles.issueSection}>
        <View style={styles.issueTypeRow}>
          <View style={[styles.issueIcon, { backgroundColor: colors.primary + "20" }]}>
            <Ionicons name={getIssueIcon(item.issueType)} size={20} color={colors.primary} />
          </View>
          <Text style={[styles.issueType, { color: colors.textDark }]}>{item.issueType}</Text>
        </View>
        <Text style={[styles.issueDescription, { color: colors.textMuted }]}>{item.description}</Text>
      </View>

      <View style={styles.requestFooter}>
        <View style={styles.dateRow}>
          <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
          <Text style={[styles.dateText, { color: colors.textMuted }]}>Reported: {item.reportedDate}</Text>
        </View>
        {item.status === "pending" && (
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={(e) => {
              e.stopPropagation();
              console.log("Start work on", item.id);
            }}
          >
            <Text style={styles.actionButtonText}>Start Work</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 60 }} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
        <Text style={{ textAlign: "center", marginTop: 60, color: colors.textDark }}>{error}</Text>
      </View>
    );
  }

  const mappedRequests = maintenanceRequests.map((r) => ({
    id: r.id,
    tenantName: r.tenant_name || r.tenantID || "Tenant",
    hostelName: r.hostel_name || r.hostel || "Hostel",
    roomNumber: r.location || "",
    issueType: r.priority ? r.priority.charAt(0).toUpperCase() + r.priority.slice(1) : "General",
    description: r.description || "",
    reportedDate: r.created_at || "",
    status: r.status || "pending",
    priority: r.priority || "medium",
  }));

  const filteredRequests = activeFilter === "All"
    ? mappedRequests
    : mappedRequests.filter(req => {
        if (activeFilter === "Pending") return req.status === "pending";
        if (activeFilter === "In Progress") return req.status === "in_progress";
        if (activeFilter === "Resolved") return req.status === "resolved";
        return true;
      });

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textDark }]}>Maintenance</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {filteredRequests.length} {filteredRequests.length === 1 ? "request" : "requests"}
          </Text>
        </View>
      </View>

      {/* Filter Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterContainer}
        contentContainerStyle={styles.filterContent}
      >
        {filterTabs.map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[
              styles.filterTab,
              activeFilter === tab && { backgroundColor: colors.primary },
              { borderColor: colors.border },
            ]}
            onPress={() => setActiveFilter(tab)}
          >
            <Text
              style={[
                styles.filterTabText,
                { color: activeFilter === tab ? "#fff" : colors.textDark },
              ]}
            >
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        <FlatList
          data={filteredRequests}
          keyExtractor={(item) => item.id}
          renderItem={renderRequestCard}
          scrollEnabled={false}
          contentContainerStyle={styles.listContainer}
        />
      </ScrollView>

      <LandlordBottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
  },
  filterContainer: {
    maxHeight: 50,
    marginBottom: 8,
  },
  filterContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
  },
  listContainer: {
    padding: 16,
  },
  requestCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  requestHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  requestInfo: {
    flex: 1,
  },
  tenantRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
    gap: 8,
  },
  tenantName: {
    fontSize: 18,
    fontWeight: "700",
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: "700",
  },
  locationText: {
    fontSize: 14,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600",
  },
  issueSection: {
    marginBottom: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
  },
  issueTypeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  issueIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 8,
  },
  issueType: {
    fontSize: 16,
    fontWeight: "600",
  },
  issueDescription: {
    fontSize: 14,
    lineHeight: 20,
  },
  requestFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  dateText: {
    fontSize: 12,
    marginLeft: 4,
  },
  actionButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  actionButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
});




