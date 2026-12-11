import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  ScrollView,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getNotifications, markNotificationsRead } from "../../lib/api";

const FILTER_OPTIONS = [
  { label: "All", value: "all" },
  { label: "Applications", value: "application" },
  { label: "Payment", value: "payment" },
  { label: "Maintenance", value: "maintenance" },
  { label: "Damage", value: "damage" },
  { label: "Lease", value: "lease" },
];

export default function LandlordNotifications() {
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

  const loadNotifications = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await getNotifications();
      const fetchedNotifications = res.data || [];
      
      // Map backend notifications to frontend format
      const mappedNotifications = fetchedNotifications.map((notif) => ({
        id: notif.id.toString(),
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
      setError("Failed to load notifications");
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  };

  // Helper functions to map backend data to frontend format
  const mapNotificationType = (type) => {
    const typeMap = {
      'application_received': 'application',
      'application_offered': 'application',
      'application_accepted': 'application',
      'application_rejected': 'application',
      'payment_received': 'payment',
      'payment_overdue': 'payment',
      'contract_signed': 'lease',
    };
    return typeMap[type] || 'application';
  };

  const formatTime = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const getPriority = (type) => {
    if (type === 'payment_overdue') return 'high';
    if (type === 'application_received') return 'medium';
    return 'low';
  };

  const getIcon = (type) => {
    const iconMap = {
      'application_received': 'document-text',
      'application_offered': 'checkmark-circle',
      'application_accepted': 'checkmark-done-circle',
      'application_rejected': 'close-circle',
      'payment_received': 'cash',
      'payment_overdue': 'alert-circle',
      'contract_signed': 'document',
    };
    return iconMap[type] || 'notifications';
  };

  const getColor = (type) => {
    const colorMap = {
      'application_received': '#3b82f6',
      'application_offered': '#10b981',
      'application_accepted': '#10b981',
      'application_rejected': '#ef4444',
      'payment_received': '#10b981',
      'payment_overdue': '#ef4444',
      'contract_signed': '#8b5cf6',
    };
    return colorMap[type] || '#6b7280';
  };

  const getActionText = (type) => {
    const actionMap = {
      'application_received': 'View',
      'application_offered': 'View',
      'application_accepted': 'View',
      'payment_overdue': 'Remind',
    };
    return actionMap[type] || null;
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadNotifications();
    setTimeout(() => setRefreshing(false), 1000);
  }, []);

  const filteredNotifications =
    selectedFilter === "all"
      ? notifications
      : notifications.filter((n) => n.type === selectedFilter);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAsRead = async (id) => {
    try {
      // Optimistically update UI
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      // Call backend
      await markNotificationsRead([id]);
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };

  const deleteNotification = (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const clearAll = async () => {
    Alert.alert("Clear All", "Remove all notifications?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            // Mark all as read in backend
            await markNotificationsRead([], true);
            // Clear local state
            setNotifications([]);
          } catch (err) {
            console.error("Failed to clear notifications:", err);
            Alert.alert("Error", "Failed to clear notifications. Please try again.");
          }
        },
      },
    ]);
  };

  const renderNotificationCard = ({ item }) => (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={() => markAsRead(item.id)}
      style={[
        styles.notificationCard,
        {
          backgroundColor: colors.card,
          borderLeftColor: item.color,
        },
      ]}
    >
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: item.color + "15" }]}>
          <Ionicons name={item.icon} size={20} color={item.color} />
        </View>
        <View style={styles.cardTitleSection}>
          <Text style={[styles.cardTitle, { color: colors.textDark }]}>
            {item.title}
          </Text>
          <Text style={[styles.cardTime, { color: colors.textMuted }]}>
            {item.time}
          </Text>
        </View>
        {!item.read && (
          <View style={[styles.badge, { backgroundColor: item.color }]} />
        )}
      </View>

      <Text
        style={[styles.cardMessage, { color: colors.textDark }]}
        numberOfLines={2}
      >
        {item.message}
      </Text>

      <View style={styles.cardFooter}>
        <View style={styles.badgesRow}>
          {item.priority === "high" && (
            <View style={[styles.priorityBadge, { backgroundColor: "#ef444415" }]}>
              <Text style={styles.priorityText}>URGENT</Text>
            </View>
          )}
          {item.priority === "medium" && (
            <View style={[styles.priorityBadge, { backgroundColor: "#f5a50b15" }]}>
              <Text style={[styles.priorityText, { color: "#f5a50b" }]}>
                SOON
              </Text>
            </View>
          )}
        </View>
        <View style={styles.actionRow}>
          {item.actionText && (
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: item.color + "20" }]}
              onPress={() => {
                markAsRead(item.id);
                if (item.actionText === "View" && item.applicationId) {
                  // Navigate to application details
                  router.push(`/(super_admin)/ApplicationDetails?id=${item.applicationId}`);
                } else {
                  Alert.alert("Action", `${item.actionText} for ${item.title}`);
                }
              }}
            >
              <Text style={[styles.actionBtnText, { color: item.color }]}>
                {item.actionText}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => deleteNotification(item.id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <ResponsiveShell userType="super_admin">
      <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 20, paddingBottom: 16 }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={28} color={colors.textDark} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Notifications
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
            {unreadCount} unread
          </Text>
        </View>
        {notifications.length > 0 && (
          <TouchableOpacity onPress={clearAll}>
            <Ionicons name="trash-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter Buttons */}
      {notifications.length > 0 && (
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContainer}
          style={styles.filterScrollView}
        >
          {FILTER_OPTIONS.map((filter) => (
            <TouchableOpacity
              key={filter.value}
              style={[
                styles.filterTab,
                { borderColor: colors.border },
                selectedFilter === filter.value && { backgroundColor: colors.primary + "22", borderColor: colors.primary },
              ]}
              onPress={() => setSelectedFilter(filter.value)}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: selectedFilter === filter.value ? colors.primary : colors.textMuted },
                ]}
              >
                {filter.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Content */}
      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.emptyContent}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
            Error Loading Notifications
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            {error}
          </Text>
        </View>
      ) : notifications.length === 0 ? (
        <View style={styles.emptyContent}>
          <LinearGradient
            colors={[colors.primary + "20", colors.primary + "05"]}
            style={styles.emptyIcon}
          >
            <Ionicons
              name="notifications-off-outline"
              size={48}
              color={colors.primary}
            />
          </LinearGradient>
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
            All Caught Up!
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            No notifications at this time
          </Text>
        </View>
      ) : filteredNotifications.length === 0 ? (
        <View style={styles.emptyContent}>
          <Ionicons name="filter-outline" size={40} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
            No {selectedFilter} notifications
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textMuted }]}>
            Try a different filter
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredNotifications}
          renderItem={renderNotificationCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          scrollEnabled={true}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          }
        />
      )}
      </View>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    gap: 12,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800",
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: "500",
    marginTop: 2,
  },
  filterScrollView: {
    flexGrow: 0,
    marginBottom: 8,
  },
  filterContainer: {
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  filterTab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: "500",
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6,
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: "center",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingBottom: 140,
  },
  notificationCard: {
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    borderLeftWidth: 4,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 10,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 2,
  },
  cardTitleSection: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  cardTime: {
    fontSize: 11,
  },
  badge: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 4,
  },
  cardMessage: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  badgesRow: {
    flexDirection: "row",
    gap: 6,
    flex: 1,
  },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#ef4444",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
