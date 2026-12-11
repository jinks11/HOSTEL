/*
Overview:
- Tenant screen for viewing notifications.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Displays messages and allows basic actions; routed via Expo Router.
*/

import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useForegroundRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import BottomNav from "../../components/BottomNav";
import { getProfile, getNotifications, markNotificationsRead } from "../../services/api";

const FILTER_OPTIONS = [
  { label: "All", value: "all" },
  { label: "Payment", value: "payment" },
  { label: "Maintenance", value: "maintenance" },
  { label: "Service", value: "service" },
  { label: "Events", value: "event" },
  { label: "Security", value: "security" },
];

export default function Notifications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [notifications, setNotifications] = useState([]);
  const [selectedFilter, setSelectedFilter] = useState("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [])
  );

  const mapNotificationType = (type) => {
    const typeMap = {
      application_received: "application",
      application_offered: "application",
      application_accepted: "application",
      application_rejected: "application",
      payment_received: "payment",
      payment_overdue: "payment",
      contract_signed: "lease",
      damage_report_created: "maintenance",
      damage_report_updated: "maintenance",
    };
    return typeMap[type] || "application";
  };

  const formatDateShort = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    const dd = String(date.getDate()).padStart(2, "0");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mmm = months[date.getMonth()];
    const yyyy = date.getFullYear();
    return `${dd} ${mmm} ${yyyy}`;
  };

  const formatTime = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return formatDateShort(dateString);
  };

  const getPriority = (type) => {
    if (type === "payment_overdue") return "high";
    if (type === "application_received") return "medium";
    return "low";
  };

  const getIcon = (type) => {
    const iconMap = {
      application_received: "document-text",
      application_offered: "sparkles",
      application_accepted: "checkmark-circle",
      application_rejected: "close-circle",
      payment_received: "wallet",
      payment_overdue: "alert-circle",
      contract_signed: "create",
      damage_report_created: "hammer",
      damage_report_updated: "construct",
    };
    return iconMap[type] || "notifications";
  };

  const getColor = (type) => {
    const colorMap = {
      application_received: "#3b82f6",
      application_offered: "#10b981",
      application_accepted: "#10b981",
      application_rejected: "#ef4444",
      payment_received: "#10b981",
      payment_overdue: "#ef4444",
      contract_signed: "#8b5cf6",
      damage_report_created: "#f59e0b",
      damage_report_updated: "#3b82f6",
    };
    return colorMap[type] || "#6b7280";
  };

  const getActionText = (type) => {
    const actionMap = {
      application_received: "Review",
      application_offered: "View Offer",
      application_accepted: "View Details",
      payment_overdue: "Pay Now",
    };
    return actionMap[type] || null;
  };

  useForegroundRefresh(() => loadNotifications(true));

  const loadNotifications = async (quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      setError("");
      const res = await getNotifications();
      const fetchedNotifications = res.data || [];

      const mappedNotifications = fetchedNotifications.map((notif) => ({
        id: notif.id.toString(),
        notificationType: notif.notification_type,
        type: mapNotificationType(notif.notification_type),
        title: notif.title,
        message: notif.message,
        time: formatTime(notif.created_at),
        read: notif.is_read,
        priority: getPriority(notif.notification_type),
        icon: getIcon(notif.notification_type),
        color: getColor(notif.notification_type),
        actionText: getActionText(notif.notification_type),
        applicationId: notif.related_application,
        hostelId: notif.related_hostel,
      }));

      setNotifications(mappedNotifications);
    } catch (err) {
      console.error("Failed to load notifications:", err);
      if (quiet) return;
      setError("Failed to load notifications");
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadNotifications(true).finally(() => setRefreshing(false));
  }, []);

  const filteredNotifications =
    selectedFilter === "all"
      ? notifications
      : notifications.filter((n) => n.type === selectedFilter);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAsRead = async (id) => {
    try {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      await markNotificationsRead([id]);
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };

  const handleNotificationPress = async (item) => {
    await markAsRead(item.id);

    if (item.notificationType === "damage_report_created" || item.notificationType === "damage_report_updated") {
      router.push("/(tenant)/DamageReport");
      return;
    }

    if (item.type === "application") {
      router.push("/(tenant)/Applications");
      return;
    }

    if (item.type === "payment") {
      router.push("/(tenant)/PaymentHistory");
    }
  };

  const deleteNotification = (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const clearAll = async () => {
    try {
      await markNotificationsRead([], true);
      setNotifications([]);
    } catch (err) {
      console.error("Failed to clear notifications:", err);
    }
  };

  const renderNotificationItem = ({ item }) => (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={() => handleNotificationPress(item)}
      style={[
        styles.notificationItem,
        !item.read && { backgroundColor: item.color + "08" }, // Very subtle tint for unread
      ]}
    >
      <View style={styles.itemLayout}>
        {/* Left: Icon */}
        <View style={[styles.iconBox, { backgroundColor: item.color + "15" }]}>
          <Ionicons name={item.icon} size={22} color={item.color} />
          {!item.read && <View style={[styles.unreadDot, { backgroundColor: item.color }]} />}
        </View>

        {/* Right: Content */}
        <View style={styles.contentBox}>
          <View style={styles.contentHeader}>
            <Text style={[styles.itemTitle, { color: colors.textDark }]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={[styles.itemTime, { color: colors.textMuted }]}>
              {item.time}
            </Text>
          </View>

          <Text style={[styles.itemMessage, { color: colors.textMuted }]} numberOfLines={2}>
            {item.message}
          </Text>

          {/* Footer Actions */}
          {(item.actionText || item.priority !== "low") && (
            <View style={styles.itemFooter}>
              <View style={styles.tagsRow}>
                {item.priority === "high" && (
                  <View style={[styles.tag, { backgroundColor: "#ef444415" }]}>
                    <Text style={[styles.tagText, { color: "#ef4444" }]}>Urgent</Text>
                  </View>
                )}
                {item.priority === "medium" && (
                  <View style={[styles.tag, { backgroundColor: "#f5a50b15" }]}>
                    <Text style={[styles.tagText, { color: "#f5a50b" }]}>Notice</Text>
                  </View>
                )}
                {item.actionText && (
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: item.color }]}
                    onPress={() => handleNotificationPress(item)}
                  >
                    <Text style={styles.actionBtnText}>{item.actionText}</Text>
                  </TouchableOpacity>
                )}
              </View>
              
              {/* Subtle Dismiss Button */}
              <TouchableOpacity
                onPress={() => deleteNotification(item.id)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={styles.dismissBtn}
              >
                <Ionicons name="close" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 20 }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.card }]}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Notifications
          </Text>
          {unreadCount > 0 && (
            <View style={[styles.badgeContainer, { backgroundColor: colors.primary }]}>
              <Text style={styles.badgeText}>{unreadCount}</Text>
            </View>
          )}
        </View>
        {notifications.length > 0 && (
          <TouchableOpacity onPress={clearAll} style={styles.clearBtn}>
            <Text style={[styles.clearBtnText, { color: colors.primary }]}>Clear all</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Modern Filter Pills */}
      {notifications.length > 0 && (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterContainer}
            style={styles.filterScrollView}
          >
            {FILTER_OPTIONS.map((filter) => {
              const isActive = selectedFilter === filter.value;
              return (
                <TouchableOpacity
                  key={filter.value}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: isActive ? colors.primary : colors.card,
                    },
                  ]}
                  onPress={() => setSelectedFilter(filter.value)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      {
                        color: isActive ? "#fff" : colors.textMuted,
                        fontWeight: isActive ? "600" : "500",
                      },
                    ]}
                  >
                    {filter.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Content */}
      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.emptyState}>
          <View style={[styles.emptyIconBox, { backgroundColor: "#ef444415" }]}>
            <Ionicons name="alert-outline" size={32} color="#ef4444" />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>Oops!</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>{error}</Text>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={[styles.emptyIconBox, { backgroundColor: colors.primary + "15" }]}>
            <Ionicons name="notifications-outline" size={32} color={colors.primary} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>All caught up</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            You have no new notifications right now.
          </Text>
        </View>
      ) : filteredNotifications.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="funnel-outline" size={40} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>No matches</Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            You don't have any {selectedFilter} notifications.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredNotifications}
          renderItem={renderNotificationItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => (
            <View style={[styles.separator, { backgroundColor: colors.border + "50" }]} />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        />
      )}

      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  badgeContainer: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  clearBtn: {
    padding: 8,
  },
  clearBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  filterScrollView: {
    flexGrow: 0,
    marginBottom: 8,
  },
  filterContainer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
    flexDirection: "row",
  },
  filterPill: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 24, // softer pill shape
  },
  filterPillText: {
    fontSize: 14,
    letterSpacing: 0.2,
  },
  listContent: {
    paddingBottom: 120,
  },
  separator: {
    height: 1,
    marginLeft: 76, // aligns with the content body, skipping the icon
    marginRight: 16,
  },
  notificationItem: {
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  itemLayout: {
    flexDirection: "row",
    gap: 16,
  },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  unreadDot: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#fff", // Adjust this if your background isn't white
  },
  contentBox: {
    flex: 1,
    justifyContent: "center",
  },
  contentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: "700",
    flex: 1,
    marginRight: 8,
  },
  itemTime: {
    fontSize: 12,
    fontWeight: "500",
  },
  itemMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  itemFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  tagsRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },
  dismissBtn: {
    padding: 4,
    backgroundColor: "transparent",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    marginTop: 60,
  },
  emptyIconBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 15,
    textAlign: "center",
    lineHeight: 22,
  },
});