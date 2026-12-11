/*
Overview:
- Tenant home/dashboard screen.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Entry point for tenant navigation and overview; routed via Expo Router.
*/

// app/Home.jsx
import { useForegroundRefresh } from "../../components/useForegroundRefresh";
import React, { useState, useEffect } from "react";
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ScrollView, 
  ActivityIndicator,
  ImageBackground,
  Dimensions,
  Image,
  Platform,
  Alert,
  RefreshControl,
  Linking,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../../contexts/ThemeContext";
import BottomNav from "../../components/BottomNav";
import { getProfile, getHostelBlocks, getNotificationCount, getMyApplications, getNotifications } from "../../services/api";

const { width } = Dimensions.get("window");

// Modernized Hostel Services Icons
const hostelServices = [
  { id: "1", name: "Swimming Pool", icon: "water-sharp", price: "K 50/day", available: true, color: "#38bdf8" },
  { id: "2", name: "Gym Access", icon: "barbell-sharp", price: "K 80/month", available: true, color: "#f472b6" },
  { id: "3", name: "Laundry Service", icon: "shirt-sharp", price: "K 30/load", available: true, color: "#818cf8" },
  { id: "4", name: "Study Room", icon: "book-sharp", price: "Free", available: true, color: "#fbbf24" },
  { id: "5", name: "Parking", icon: "car-sport-sharp", price: "K 100/month", available: true, color: "#a3a3a3" },
  { id: "6", name: "Event Hall", icon: "megaphone-sharp", price: "K 500/day", available: true, color: "#a78bfa" },
];

// Modernized Maintenance Icons
const maintenanceCategories = [
  { id: "1", name: "Plumbing", icon: "water-sharp", examples: "Leaking taps, clogged drains", color: "#0ea5e9" },
  { id: "2", name: "Electrical", icon: "flash-sharp", examples: "Power outage, faulty switches", color: "#eab308" },
  { id: "3", name: "Furniture", icon: "bed-sharp", examples: "Broken bed, damaged desk", color: "#f43f5e" },
  { id: "4", name: "HVAC", icon: "snow-sharp", examples: "AC not working, heating issues", color: "#3b82f6" },
  { id: "5", name: "General", icon: "construct-sharp", examples: "Door locks, windows", color: "#64748b" },
  { id: "6", name: "Cleaning", icon: "sparkles-sharp", examples: "Room cleaning, pest control", color: "#8b5cf6" },
];

// Modernized Quick Action Icons
const hostelQuickActions = [
  { id: "1", name: "Report Issue", icon: "alert-circle-sharp", screen: "MaintenanceReport", color: "#ef4444" },
  { id: "2", name: "Book Service", icon: "calendar-clear-sharp", screen: "Services", color: "#8b5cf6" },
  { id: "3", name: "Contact Landlord", icon: "chatbubbles-sharp", screen: "ContactManager", color: "#f59e0b" },
  { id: "4", name: "Visitor Pass", icon: "shield-checkmark-sharp", screen: "VisitorPass", color: "#10b981" },
  { id: "5", name: "Extend Lease", icon: "time-sharp", screen: "LeaseExtension", color: "#06b6d4" },
];

const recentAlerts = [
  { id: "1", type: "maintenance", message: "Scheduled water maintenance tomorrow 9AM-12PM", time: "2 hours ago", priority: "medium" },
  { id: "2", type: "service", message: "Gym will be closed for renovation next week", time: "1 day ago", priority: "low" },
  { id: "3", type: "payment", message: "Next rent payment due in 5 days", time: "2 days ago", priority: "high" },
  { id: "4", type: "event", message: "Hostel BBQ party this Saturday at 4PM", time: "3 days ago", priority: "low" },
];

const featuredHostels = [
  { id: "1", name: "Kalundu BH", price: "K 1,900", rating: 5.0, distance: "10 mins", amenities: ["WiFi", "Gym", "Pool"], genderType: "mixed" },
  { id: "2", name: "Kamloops BH", price: "K 1,100", rating: 3.9, distance: "20 mins", amenities: ["WiFi", "Parking"], genderType: "male" },
  { id: "3", name: "Kalingalinga BH", price: "K 900", rating: 4.2, distance: "25 mins", amenities: ["WiFi", "Study Room"], genderType: "female" },
];

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  
  // Helper function to convert hex color to rgba with transparency
  const hexToRgba = (hex, alpha = 0.1) => {
    if (!hex || typeof hex !== 'string') return `rgba(30, 136, 255, ${alpha})`;
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };
  
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [hostelData, setHostelData] = useState(null);
  const [currentHostel, setCurrentHostel] = useState(null);
  const [notificationCount, setNotificationCount] = useState(0);
  const [recentActivity, setRecentActivity] = useState([]);
  const [paidApplication, setPaidApplication] = useState(null);
  
  useFocusEffect(
    React.useCallback(() => {
      fetchHomeData();
    }, [])
  );

  useForegroundRefresh(async () => {
    try {
      const { data } = await getNotificationCount();
      setNotificationCount(data.unread_count);
    } catch { /* Keep the current count while offline. */ }
  });

  const fetchHomeData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [profileRes, hostelRes, notifRes, appRes, allNotifRes] = await Promise.all([
        getProfile(),
        getHostelBlocks({ limit: 10 }),
        getNotificationCount().catch(() => ({ data: { unread_count: 0 } })),
        getMyApplications({ limit: 10 }).catch(() => ({ data: { results: [] } })),
        getNotifications().catch(() => ({ data: { results: [] } })),
      ]);
      
      setProfileData(profileRes.data);
      setHostelData(hostelRes.data);
      setNotificationCount(notifRes?.data?.unread_count || 0);

      if (profileRes.data?.hostel) {
        setCurrentHostel(profileRes.data.hostel);
      } else if (hostelRes.data?.results?.length > 0) {
        setCurrentHostel(hostelRes.data.results[0]);
      }

      // Find paid application
      const apps = Array.isArray(appRes?.data) ? appRes.data : appRes?.data?.results || [];
      const paid = apps.find(app => app.status?.toLowerCase() === 'paid');
      if (paid) {
        setPaidApplication(paid);
      }

      // Combine applications and notifications into recent activity
      const activity = constructRecentActivity(
        apps,
        Array.isArray(allNotifRes?.data) ? allNotifRes.data : allNotifRes?.data?.results || []
      );
      setRecentActivity(activity);
    } catch (err) {
      setError(err.message || "Failed to load data");
      Alert.alert("Error", "Failed to load dashboard data. Please try again.");
    } finally {
      setLoading(false);
      if (refreshing) setRefreshing(false);
    }
  };

  const constructRecentActivity = (applications, notifications) => {
    const activity = [];

    // Map applications to activity items
    applications.forEach((app) => {
      let message = "";
      let status = "pending";
      let type = "application";

      // Get hostel name from either block or hostel_block field
      const hostelName = app.hostel_name || app.block?.name || (typeof app.block === 'string' ? app.block : "a hostel");
      
      // Normalize status to lowercase for comparison
      const appStatus = app.status?.toLowerCase() || "pending";

      if (appStatus === "pending") {
        message = `Applied for ${hostelName}`;
        status = "pending";
      } else if (appStatus === "offered") {
        message = `Offered a room at ${hostelName}`;
        status = "confirmed";
      } else if (appStatus === "accepted") {
        message = `Accepted accommodation at ${hostelName}`;
        status = "success";
      } else if (appStatus === "rejected") {
        message = `Application rejected for ${hostelName}`;
        status = "pending";
      } else if (appStatus === "cancelled") {
        message = `Cancelled application for ${hostelName}`;
        status = "pending";
      }

      activity.push({
        id: `app-${app.id}`,
        type,
        message,
        time: formatRelativeTime(app.created_at),
        status,
        timestamp: new Date(app.created_at),
      });
    });

    // Map notifications to activity items
    notifications.forEach((notif) => {
      let type = "application";
      let status = "pending";

      // Map notification types to activity types
      if (notif.notification_type?.includes("payment")) {
        type = "payment";
        status = notif.notification_type === "payment_overdue" ? "pending" : "success";
      } else if (notif.notification_type?.includes("application")) {
        type = "application";
        status = notif.notification_type === "application_accepted" ? "success" : "pending";
      } else if (notif.notification_type?.includes("contract")) {
        type = "lease";
        status = "success";
      }

      activity.push({
        id: `notif-${notif.id}`,
        type,
        message: notif.title || notif.message,
        time: formatRelativeTime(notif.created_at),
        status,
        timestamp: new Date(notif.created_at),
      });
    });

    // Sort by timestamp (most recent first) and limit to 10
    return activity
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 10);
  };

  const formatDateShort = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    const dd = String(date.getDate()).padStart(2, "0");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mmm = months[date.getMonth()];
    const yyyy = date.getFullYear();
    return `${dd}-${mmm}-${yyyy}`;
  };

  const calculateStayDuration = (startDate, endDate) => {
    if (!startDate || !endDate) return "";
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const months = Math.floor(diffDays / 30);
    const remainingDays = diffDays % 30;
    
    if (months > 0 && remainingDays > 0) {
      return `${months}m ${remainingDays}d`;
    } else if (months > 0) {
      return `${months} month${months > 1 ? 's' : ''}`;
    } else {
      return `${diffDays} day${diffDays > 1 ? 's' : ''}`;
    }
  };

  const formatRelativeTime = (dateString) => {
    if (!dateString) return "Just now";
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
    return formatDateShort(dateString);
  };

  const onRefresh = React.useCallback(() => {
    setRefreshing(true);
    fetchHomeData();
  }, []);

  const greeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 18) return 'Good Afternoon';
    return 'Good Evening';
  };

  const normalizeGenderType = (value) => {
    if (!value) return "unknown";
    const normalized = String(value).toLowerCase();
    if (normalized.includes("male") || normalized.includes("boys")) return "male";
    if (normalized.includes("female") || normalized.includes("girls")) return "female";
    if (normalized.includes("mixed") || normalized.includes("both") || normalized.includes("co")) return "mixed";
    return normalized;
  };

  const getGenderLabel = (value) => {
    const genderType = normalizeGenderType(value);
    if (genderType === "male") return "Male only";
    if (genderType === "female") return "Female only";
    if (genderType === "mixed") return "Co-boarding";
    return "Not specified";
  };

  const renderServiceCard = ({ item }) => (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[styles.serviceCard, { backgroundColor: colors.card }]}
      onPress={() => router.push("/(tenant)/ComingSoon")}
    >
      <View style={[styles.serviceIconContainer, { backgroundColor: item.color + "15" }]}>
        <Ionicons name={item.icon} size={24} color={item.color} />
      </View>
      <View style={styles.serviceMeta}>
        <Text style={[styles.serviceName, { color: colors.textDark }]}>{item.name}</Text>
        <Text style={[styles.servicePrice, { color: colors.primary }]}>{item.price}</Text>
      </View>
      <View style={[styles.statusDot, { backgroundColor: item.available ? "#10b981" : "#ef4444" }]} />
    </TouchableOpacity>
  );

  const renderMaintenanceCategory = ({ item }) => (
    <TouchableOpacity
      activeOpacity={0.7}
      style={[styles.maintenanceCard, { backgroundColor: colors.card }]}
      onPress={() => router.push({
        pathname: "/(tenant)/DamageReport",
        params: {
          category: item.id,
          categoryName: item.name,
          categoryExamples: item.examples
        }
      })}
    >
       <LinearGradient colors={[hexToRgba(item.color, 0.1), hexToRgba(item.color, 0.05)]} style={styles.maintenanceGradient}>
        <View style={styles.maintenanceHeader}>
          <Ionicons name={item.icon} size={28} color={item.color} />
          <Ionicons name="add-circle" size={20} color={item.color} style={{ opacity: 0.5 }} />
        </View>
        <View style={styles.maintenanceTextContainer}>
          <Text style={[styles.maintenanceName, { color: colors.textDark }]}>{item.name}</Text>
          <Text style={[styles.maintenanceExamples, { color: colors.textMuted }]} numberOfLines={1}>{item.examples}</Text>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );

  const renderQuickAction = ({ item }) => {
    const isDamageReportLocked = item.id === "1" && !profileData?.hostel;

    return (
    <TouchableOpacity
      style={[styles.quickActionItem, isDamageReportLocked && { opacity: 0.45 }]}
      onPress={() => {
        if (item.id === "1") {
          if (isDamageReportLocked) {
            Alert.alert(
              "Unavailable",
              "Damage reporting is available only after you are occupied in a hostel."
            );
            return;
          }
          // Report Issue -> DamageReport
          router.push("/(tenant)/DamageReport");
        } else if (item.id === "3") {
          // Contact Manager
          router.push("/(tenant)/ContactManager");
        } else {
          router.push("/(tenant)/ComingSoon");
        }
      }}
    >
      <View style={[styles.quickActionIconCircle, { backgroundColor: item.color + "15" }]}>
        <Ionicons name={item.icon} size={22} color={item.color} />
      </View>
      <Text style={[styles.quickActionText, { color: isDamageReportLocked ? colors.textMuted : colors.textDark }]}>{item.name}</Text>
    </TouchableOpacity>
    );
  };

  const renderAlertItem = (item) => {
    const getPriorityColor = () => {
      switch (item.priority) {
        case "high": return "#ef4444";
        case "medium": return "#f59e0b";
        default: return "#3b82f6";
      }
    };
    return (
      <View key={item.id} style={[styles.alertCard, { backgroundColor: colors.card }]}>
        <View style={[styles.alertBar, { backgroundColor: getPriorityColor() }]} />
        <View style={styles.alertContent}>
          <Text style={[styles.alertMessage, { color: colors.textDark }]}>{item.message}</Text>
          <Text style={[styles.alertTime, { color: colors.textMuted }]}>{item.time}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
      </View>
    );
  };

  const renderActivityItem = (item, index, total) => {
    const getStatusColor = () => {
      if (item.status === 'success' || item.status === 'confirmed' || item.status === 'resolved') return '#10b981';
      return '#f59e0b';
    };
    return (
      <View key={item.id} style={styles.activityRow}>
        <View style={styles.timelineContainer}>
          <View style={[styles.timelineDot, { backgroundColor: getStatusColor() }]} />
          {index < total - 1 && <View style={[styles.timelineLine, { backgroundColor: colors.border }]} />}
        </View>
        <View style={[styles.activityContent, { backgroundColor: colors.card }]}>
          <Text style={[styles.activityMessage, { color: colors.textDark }]}>{item.message}</Text>
          <View style={styles.activityFooter}>
            <Text style={[styles.activityTime, { color: colors.textMuted }]}>{item.time}</Text>
            <Text style={[styles.activityStatus, { color: getStatusColor() }]}>{item.status.toUpperCase()}</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderFeaturedHostel = ({ item }) => (
    <TouchableOpacity
      activeOpacity={0.9}
      style={[styles.featuredCard, { backgroundColor: colors.card }]}
      onPress={() => router.push(`/HostelDetails/${item.id}`)}
    >
      <View style={[styles.featuredImagePlaceholder, { backgroundColor: colors.inputBackground }]}>
        <Ionicons name="business" size={32} color={colors.textMuted} />
      </View>
      <View style={styles.featuredContent}>
        <View style={styles.featuredHeader}>
          <Text style={[styles.featuredName, { color: colors.textDark }]}>{item.name}</Text>
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={10} color="#FFD700" />
            <Text style={styles.ratingText}>{item.rating}</Text>
          </View>
        </View>
        <Text style={[styles.featuredDistance, { color: colors.textMuted }]}>{item.distance} away</Text>
        <Text style={[styles.featuredPrice, { color: colors.primary }]}>{item.price}/month</Text>
        <View style={[styles.featuredGenderBadge, { backgroundColor: colors.primary + "18" }]}>
          <Ionicons name="people-outline" size={10} color={colors.primary} />
          <Text style={[styles.featuredGenderText, { color: colors.primary }]}>
            {getGenderLabel(item.genderType ?? item.gender_policy ?? item.gender_policy_label)}
          </Text>
        </View>
        <View style={styles.amenityRow}>
          {item.amenities.slice(0, 2).map((a, i) => (
             <Text key={i} style={[styles.miniAmenity, { color: colors.textMuted, backgroundColor: colors.inputBackground }]}>{a}</Text>
          ))}
        </View>
      </View>
    </TouchableOpacity>
  );

  const hasOccupiedHostel = Boolean(profileData?.hostel);
  const visibleTabs = hasOccupiedHostel ? ["Overview", "Services", "Maintenance"] : ["Overview"];
  const selectedTab = hasOccupiedHostel ? activeTab : "overview";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>

      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.background }]}>
        <View>
          <Text style={[styles.greeting, { color: colors.textMuted }]}>{greeting()},</Text>
          <Text style={[styles.userName, { color: colors.textDark }]}>{profileData?.name || "Guest"}</Text>
        </View>
        <View style={styles.headerRight}>
             <TouchableOpacity 
                   style={[styles.notificationButton, { backgroundColor: colors.card }]}
                   onPress={() => router.push("/(tenant)/Notifications")}
                    >
                   <Ionicons name="notifications-outline" size={24} color={colors.primary} />
                   {notificationCount > 0 && (
                     <View style={[styles.redDot, { borderColor: colors.background }]}>
                       <Text style={styles.notifCountText}>{notificationCount > 9 ? '9+' : notificationCount}</Text>
                     </View>
                   )}
              </TouchableOpacity>
            <TouchableOpacity style={[styles.profileButton, { backgroundColor: colors.card }]} onPress={() => router.push("/Profile")}>
                {profileData?.profile_picture ? (
                  <Image source={{ uri: profileData.profile_picture }} style={styles.profileImage} />
                ) : (
                  <View style={[styles.profileAvatar, { backgroundColor: colors.primary }]}>
                      <Text style={styles.profileInitial}>{(profileData?.name || profileData?.first_name || "U").charAt(0).toUpperCase()}</Text>
                  </View>
                )}
            </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        
        <View style={styles.heroContainer}>
          {currentHostel ? (
            <TouchableOpacity activeOpacity={0.95} onPress={() => router.push({
              pathname: "/(tenant)/Searchview",
              params: { id: currentHostel.id, showcase: "true" }
            })}>
              <ImageBackground source={{ uri: currentHostel.image || "https://via.placeholder.com/400x210" }} style={styles.heroCard} imageStyle={{ borderRadius: 24 }}>
                <LinearGradient colors={["rgba(0,0,0,0.1)", "rgba(0,0,0,0.7)"]} style={styles.heroGradient}>
                  <View style={styles.heroTopRow}>
                    <View style={styles.liveBadge}>
                      <View style={styles.liveDot} />
                      <Text style={styles.liveText}>My Residence</Text>
                    </View>
                    <View style={[styles.roomBadge, { backgroundColor: colors.card }]}>
                      <Text style={[styles.roomBadgeText, { color: colors.textDark }]}>{profileData?.room_number || "Room --"}</Text>
                    </View>
                  </View>
                  <View style={styles.heroBottomContent}>
                    <Text style={styles.hostelName}>{currentHostel.name}</Text>
                    <View style={styles.locationRow}>
                      <Ionicons name="location-sharp" size={14} color="#ddd" />
                      <Text style={[styles.hostelAddress, { color: colors.textMuted }]}>{currentHostel.address}</Text>
                    </View>
                  </View>
                </LinearGradient>
              </ImageBackground>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity activeOpacity={0.95} onPress={() => router.push("/Search")}>
              <LinearGradient colors={[colors.primary || "#1E88FF", "#7C3AED"]} style={styles.heroCard}>
                <View style={styles.heroGradient}>
                  <View style={styles.heroTopRow}>
                    <View style={styles.liveBadge}><Ionicons name="search-sharp" size={12} color="#fff" /><Text style={styles.liveText}>Available</Text></View>
                  </View>
                  <View style={styles.heroBottomContent}>
                    <Text style={styles.hostelName}>Find Your Perfect Hostel</Text>
                    <TouchableOpacity style={styles.browseButton} onPress={() => router.push("/Search")}>
                      <Text style={styles.browseButtonText}>Browse Hostels</Text>
                      <Ionicons name="arrow-forward-sharp" size={16} color={colors.primary} />
                    </TouchableOpacity>
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          )}
        </View>

        {profileData?.hostel && (
          <View style={styles.quickActionsWrapper}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickActionsContainer}>
              {hostelQuickActions.map((action) => (
                <View key={action.id} style={{ marginRight: 20 }}>
                  {renderQuickAction({ item: action })}
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: colors.textDark }]}>Rent & Lease</Text></View>
          {paidApplication ? (
            <TouchableOpacity activeOpacity={0.9} onPress={() => router.push({
              pathname: "/(tenant)/Payment",
              params: {
                applicationId: paidApplication.id.toString(),
                contractId: paidApplication.contract_id?.toString(),
              },
            })}>
              <LinearGradient colors={["#4F46E5", "#7C3AED"]} style={styles.rentCard}>
                <View style={styles.paymentStatusHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rentLabel}>Current Stay</Text>
                    <Text style={styles.rentAmount}>{paidApplication.hostel_name}</Text>
                  </View>
                  <View style={[styles.statusBadgeGreen, { backgroundColor: "rgba(255,255,255,0.2)" }]}>
                    <Text style={styles.statusBadgeText}>PAID</Text>
                  </View>
                </View>

                <View style={styles.paymentDetailsRow}>
                  <View style={styles.paymentDetail}>
                    <Text style={styles.paymentLabel}>Payment Made</Text>
                    <Text style={styles.paymentDate}>{paidApplication.processed_at ? formatDateShort(paidApplication.processed_at) : 'N/A'}</Text>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.paymentDetail}>
                    <Text style={styles.paymentLabel}>Valid Till</Text>
                    <Text style={styles.paymentDate}>{paidApplication.contract_end_date ? formatDateShort(paidApplication.contract_end_date) : 'N/A'}</Text>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.paymentDetail}>
                    <Text style={styles.paymentLabel}>Duration</Text>
                    <Text style={styles.paymentDate}>{calculateStayDuration(paidApplication.contract_start_date, paidApplication.contract_end_date)}</Text>
                  </View>
                </View>

                <TouchableOpacity style={[styles.payNowBtn, { backgroundColor: colors.card }]} onPress={() => router.push({
                  pathname: "/(tenant)/Payment",
                  params: {
                    applicationId: paidApplication.id.toString(),
                    contractId: paidApplication.contract_id?.toString(),
                  },
                })}>
                  <Text style={styles.payNowText}>View Stay Details</Text>
                  <Ionicons name="arrow-forward-sharp" size={16} color="#4F46E5" />
                </TouchableOpacity>
              </LinearGradient>
            </TouchableOpacity>
          ) : hasOccupiedHostel ? (
            <TouchableOpacity activeOpacity={0.9} onPress={() => router.push("/(tenant)/ComingSoon")}>
              <LinearGradient colors={["#4F46E5", "#7C3AED"]} style={styles.rentCard}>
                <View style={styles.rentHeader}>
                  <View><Text style={styles.rentLabel}>Current Balance</Text><Text style={styles.rentAmount}>{profileData?.balance || "K 0"}</Text></View>
                </View>
                <TouchableOpacity style={[styles.payNowBtn, { backgroundColor: colors.card }]} onPress={() => router.push("/(tenant)/ComingSoon")}>
                  <Text style={styles.payNowText}>Make Payment</Text>
                  <Ionicons name="flash-sharp" size={16} color="#4F46E5" />
                </TouchableOpacity>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <View>
              <LinearGradient colors={["#4F46E5", "#7C3AED"]} style={styles.rentCard}>
                <View style={styles.rentHeader}>
                  <View>
                    <Text style={styles.rentLabel}>Rent & Lease Status</Text>
                    <Text style={[styles.rentAmount, { fontSize: 26 }]}>No Active Stay</Text>
                  </View>
                </View>

                <View style={styles.paymentDetailsRow}>
                  <View style={styles.paymentDetail}>
                    <Text style={styles.paymentLabel}>Occupancy</Text>
                    <Text style={styles.paymentDate}>Not Occupied</Text>
                  </View>
                  <View style={styles.divider} />
                  <View style={styles.paymentDetail}>
                    <Text style={styles.paymentLabel}>Next Step</Text>
                    <Text style={styles.paymentDate}>Apply for a hostel</Text>
                  </View>
                </View>
              </LinearGradient>
            </View>
          )}
        </View>

        <View style={styles.tabWrapper}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabContainer}>
            {visibleTabs.map((tab) => {
              const key = tab.toLowerCase();
              const isActive = selectedTab === key;
              return (
                <TouchableOpacity key={key} style={[styles.tabPill, isActive ? { backgroundColor: colors.primary } : { backgroundColor: colors.card }]} onPress={() => setActiveTab(key)}>
                  <Text style={[styles.tabText, isActive ? { color: "#fff" } : { color: colors.textMuted }]}>{tab}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.contentContainer}>
          {selectedTab === "services" ? (
            <View style={styles.gridContainer}>{hostelServices.map(s => <View key={s.id} style={{ width: '48%' }}>{renderServiceCard({ item: s })}</View>)}</View>
          ) : selectedTab === "maintenance" ? (
             <View style={styles.gridContainer}>{maintenanceCategories.map(c => <View key={c.id} style={{ width: '48%' }}>{renderMaintenanceCategory({ item: c })}</View>)}</View>
          ) : (
            <>
              {hasOccupiedHostel && (
                <View style={styles.sectionContainer}>
                  <View style={styles.sectionHeader}><Text style={[styles.sectionTitle, { color: colors.textDark }]}>Recent Alerts</Text></View>
                  {recentAlerts.map(item => renderAlertItem(item))}
                </View>
              )}
              <View style={styles.sectionContainer}>
                <Text style={[styles.sectionTitle, { color: colors.textDark, marginBottom: 16 }]}>Recent Activity</Text>
                {recentActivity.length > 0 ? (
                  recentActivity.map((item, index) => renderActivityItem(item, index, recentActivity.length))
                ) : (
                  <View style={[styles.emptyState, { backgroundColor: colors.card }]}>
                    <Ionicons name="checkmark-circle-outline" size={48} color={colors.textMuted} />
                    <Text style={[styles.emptyStateTitle, { color: colors.textDark }]}>No Activity Yet</Text>
                    <Text style={[styles.emptyStateText, { color: colors.textMuted }]}>Your applications and interactions will appear here</Text>
                  </View>
                )}
              </View>
              {currentHostel && (currentHostel.caretaker_name || currentHostel.caretaker_phone) && (
              <View style={[styles.managerBanner, { backgroundColor: colors.card }]}>
                <View style={styles.managerInfo}>
                    <Image 
                      source={{ uri: `https://ui-avatars.com/api/?name=${encodeURIComponent(currentHostel.caretaker_name || 'Caretaker')}&background=random` }} 
                      style={styles.managerAvatar} 
                    />
                    <View>
                      <Text style={[styles.managerTitle, { color: colors.textDark }]}>
                        {currentHostel.caretaker_name || "Caretaker"}
                      </Text>
                      <Text style={[styles.managerSubtitle, { color: colors.textMuted }]}>
                        Hostel Caretaker
                      </Text>
                      {currentHostel.caretaker_phone && (
                        <Text style={[styles.managerPhone, { color: colors.primary }]}>
                          {currentHostel.caretaker_phone}
                        </Text>
                      )}
                    </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity 
                    style={[styles.actionCircle, { backgroundColor: colors.primary + "15" }]}
                    onPress={() => router.push("/(tenant)/ComingSoon")}
                  >
                    <Ionicons name="chatbubble-ellipses-sharp" size={18} color={colors.primary} />
                  </TouchableOpacity>
                  {currentHostel.caretaker_phone && (
                    <TouchableOpacity 
                      style={[styles.actionCircle, { backgroundColor: "#10b98120" }]}
                      onPress={() => {
                        const phoneNumber = currentHostel.caretaker_phone.replace(/\s+/g, '');
                        if (Platform.OS === 'android') {
                          Alert.alert(
                            "Call Caretaker",
                            `Call ${currentHostel.caretaker_name || 'caretaker'} at ${currentHostel.caretaker_phone}?`,
                            [
                              { text: "Cancel", style: "cancel" },
                              { text: "Call", onPress: () => Linking.openURL(`tel:${phoneNumber}`) }
                            ]
                          );
                        } else {
                          Linking.openURL(`tel:${phoneNumber}`);
                        }
                      }}
                    >
                      <Ionicons name="call-sharp" size={18} color="#10b981" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              )}
            </>
          )}
        </View>
      </ScrollView>
      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: "center", alignItems: "center", zIndex: 10 },
  loadingText: { marginTop: 12, fontSize: 14, fontWeight: "500" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 24, paddingBottom: 16 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  greeting: { fontSize: 14, fontWeight: "500" },
  userName: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  notificationButton: { 
    width: 44, 
    height: 44, 
    borderRadius: 22, 
    justifyContent: 'center', 
    alignItems: 'center', 
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    position: 'relative',
  },
  profileButton: { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', elevation: 2 },
  profileAvatar: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
  profileInitial: { color: '#fff', fontSize: 18, fontWeight: '700' },
  profileImage: { width: 44, height: 44, borderRadius: 22 },
  redDot: { position: 'absolute', top: 10, right: 12, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#ef4444', borderWidth: 2, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 }, 
  notifCountText: { color: '#fff', fontSize: 10, fontWeight: '800', lineHeight: 12 }, 
  heroContainer: { paddingHorizontal: 20, marginTop: 10, marginBottom: 24 },
  heroCard: { width: "100%", height: 210, borderRadius: 24, overflow: "hidden", elevation: 10 },
  heroGradient: { flex: 1, padding: 20, justifyContent: "space-between" },
  heroTopRow: { flexDirection: "row", justifyContent: "space-between" },
  liveBadge: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(0,0,0,0.5)", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#10b981", marginRight: 8 },
  liveText: { color: "#fff", fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  roomBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 }, 
  roomBadgeText: { fontSize: 12, fontWeight: "700" }, 
  heroBottomContent: {},
  hostelName: { color: "#fff", fontSize: 26, fontWeight: "800", marginBottom: 4 },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 },
  hostelAddress: { fontSize: 13 },
  browseButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 16, alignSelf: 'flex-start', marginTop: 12, gap: 8 },
  browseButtonText: { fontSize: 14, fontWeight: '700' },
  quickActionsWrapper: { marginBottom: 24 },
  quickActionsContainer: { paddingHorizontal: 20 },
  quickActionItem: { alignItems: "center", gap: 8, width: 70 },
  quickActionIconCircle: { width: 56, height: 56, borderRadius: 20, justifyContent: "center", alignItems: "center" },
  quickActionText: { fontSize: 11, fontWeight: "600", textAlign: 'center' },
  sectionContainer: { paddingHorizontal: 20, marginBottom: 24 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  rentCard: { padding: 24, borderRadius: 24, overflow: "hidden" },
  rentHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  rentLabel: { color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: '500' },
  rentAmount: { color: "#fff", fontSize: 32, fontWeight: "700" },
  payNowBtn: { flexDirection: "row", alignItems: "center", justifyContent: 'center', paddingVertical: 12, borderRadius: 16, gap: 8 },
  payNowText: { color: "#4F46E5", fontWeight: "700", fontSize: 14 },
  tabWrapper: { marginBottom: 20 },
  tabContainer: { paddingHorizontal: 20, gap: 12 },
  tabPill: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 30 },
  tabText: { fontSize: 14, fontWeight: "700" },
  contentContainer: { minHeight: 200 },
  gridContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 20, gap: 12 },
  serviceCard: { width: "100%", padding: 16, borderRadius: 20, marginBottom: 12, elevation: 2 },
  serviceIconContainer: { width: 48, height: 48, borderRadius: 16, justifyContent: "center", alignItems: "center", marginBottom: 12 },
  serviceName: { fontSize: 14, fontWeight: "700" },
  servicePrice: { fontSize: 12, fontWeight: "600" },
  statusDot: { position: "absolute", top: 16, right: 16, width: 8, height: 8, borderRadius: 4 },
  maintenanceCard: { width: '100%', height: 110, borderRadius: 20, overflow: 'hidden', elevation: 2, marginBottom: 12 },
  maintenanceGradient: { flex: 1, padding: 14, justifyContent: 'space-between' },
  maintenanceHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  maintenanceName: { fontSize: 14, fontWeight: "700" },
  maintenanceExamples: { fontSize: 11 },
  alertCard: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, marginBottom: 12, elevation: 1 },
  alertBar: { width: 4, height: 30, borderRadius: 2, marginRight: 16 },
  alertContent: { flex: 1 },
  alertMessage: { fontSize: 14, fontWeight: '600' },
  alertTime: { fontSize: 12 },
  activityRow: { flexDirection: 'row', minHeight: 70 },
  timelineContainer: { alignItems: 'center', width: 30 },
  timelineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 18 },
  timelineLine: { width: 2, flex: 1, marginVertical: 4 }, 
  activityContent: { flex: 1, marginLeft: 8, padding: 12, borderRadius: 12, marginBottom: 12, elevation: 1 },
  activityMessage: { fontSize: 14, fontWeight: '500' },
  activityFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  activityTime: { fontSize: 11 },
  activityStatus: { fontSize: 10, fontWeight: '700' },
  featuredCard: { width: 200, marginRight: 16, borderRadius: 20, padding: 12, elevation: 3, marginBottom: 10 },
  featuredImagePlaceholder: { width: "100%", height: 100, borderRadius: 16, marginBottom: 12, justifyContent: 'center', alignItems: 'center' },
  featuredName: { fontSize: 15, fontWeight: "700" },
  ratingBadge: { flexDirection: "row", alignItems: "center", backgroundColor: "#FEF9C3", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, gap: 2 },
  ratingText: { fontSize: 10, fontWeight: "700", color: "#854D0E" },
  featuredDistance: { fontSize: 12, marginBottom: 6 },
  featuredPrice: { fontSize: 14, fontWeight: "700" },
  featuredGenderBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    gap: 4,
    marginTop: 6,
    marginBottom: 8,
  },
  featuredGenderText: {
    fontSize: 10,
    fontWeight: "700",
  },
  amenityRow: { flexDirection: 'row', gap: 6 },
  miniAmenity: { fontSize: 10, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  managerBanner: { marginHorizontal: 20, padding: 16, borderRadius: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center", elevation: 2 },
  managerInfo: { flexDirection: "row", alignItems: "center", gap: 12 },
  managerAvatar: { width: 44, height: 44, borderRadius: 22 },
  managerTitle: { fontSize: 14, fontWeight: "700" },
  managerSubtitle: { fontSize: 12 },
  managerPhone: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  actionCircle: { width: 40, height: 40, borderRadius: 20, justifyContent: "center", alignItems: "center" },
  emptyState: { padding: 32, borderRadius: 16, alignItems: 'center', marginBottom: 12 },
  emptyStateTitle: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  emptyStateText: { fontSize: 12, marginTop: 8, textAlign: 'center' },
  paymentStatusHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 },
  statusBadgeGreen: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  statusBadgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  paymentDetailsRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderTopColor: "rgba(255,255,255,0.2)", borderBottomColor: "rgba(255,255,255,0.2)" },
  paymentDetail: { flex: 1, alignItems: "center" },
  paymentLabel: { color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "500", marginBottom: 6 },
  paymentDate: { color: "#fff", fontSize: 13, fontWeight: "700" },
  divider: { width: 1, height: 40, backgroundColor: "rgba(255,255,255,0.2)" },
});