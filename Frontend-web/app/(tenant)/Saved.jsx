// app/Saved.jsx
import React, { useState, useMemo, useEffect } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ScrollView, Modal, TextInput, TouchableWithoutFeedback, Keyboard, ActivityIndicator, Image, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { getWishlist, removeFromWishlist } from "../../lib/api";
import BottomNav from "../../components/BottomNav";

export default function Saved() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [savedItems, setSavedItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  // filter UI state
  const [filterVisible, setFilterVisible] = useState(false);
  const [availabilityFilter, setAvailabilityFilter] = useState("all"); // all, available, limited, full
  const [selectedServices, setSelectedServices] = useState([]);
  const [locationQuery, setLocationQuery] = useState("");
  const [minBeds, setMinBeds] = useState("");

  const availableServices = ["WiFi", "Parking", "24/7 Security", "Laundry", "Study Room"];

  useAvailabilityRefresh(async (isCurrent) => {
    const { data } = await getWishlist();
    if (!isCurrent() || !Array.isArray(data)) return;
    const blocks = new Map(data.map((block) => [String(block.id), block]));
    setSavedItems((items) => items.filter((item) => blocks.has(item.id)).map((item) => {
      const block = blocks.get(item.id);
      const availableBeds = block.available_bedspaces ?? 0;
      return { ...item, availableBeds, bedspaceStatus: availableBeds >= 3 ? "available" : availableBeds > 0 ? "limited" : "full" };
    }));
  }, !loading && savedItems.length > 0);

  // Fetch saved hostels from backend
  useEffect(() => {
    async function fetchSavedHostels() {
      try {
        setLoading(true);
        setError(null);
        const res = await getWishlist();
        const hostels = Array.isArray(res?.data) ? res.data : [];
        // Transform backend data to match UI expectations
        const transformed = hostels.map(h => ({
          id: h.id.toString(),
          name: h.name || "Unknown Hostel",
          price: h.min_price || h.bedspace_price ? `K ${h.min_price || h.bedspace_price}` : "N/A",
          beds: h.total_bedspaces || h.room_count || 0,
          availableBeds: h.available_bedspaces || 0,
          rating: h.rating || 0,
          reviews: h.review_count || h.reviews || 0,
          distance: h.location || "Unknown",
          savedDate: "Recently",
          bedspaceStatus: h.available_bedspaces > 0 ? (h.available_bedspaces >= 3 ? "available" : "limited") : "full",
          image: Array.isArray(h.hostel_images) && h.hostel_images.length > 0 ? h.hostel_images[0] : null,
        }));
        setSavedItems(transformed);
      } catch (e) {
        // Handle 404 gracefully - no hostels in system yet
        if (e.response?.status === 404) {
          console.log("No hostels in system yet");
          setSavedItems([]);
          setError(null);
        } else {
          console.error("Failed to load wishlist:", e);
          setError("Failed to load saved hostels");
        }
      } finally {
        setLoading(false);
      }
    }
    fetchSavedHostels();
  }, []);

  const toggleService = (svc) => {
    setSelectedServices((prev) => (prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]));
  };

  const clearFilters = () => {
    setAvailabilityFilter("all");
    setSelectedServices([]);
    setLocationQuery("");
    setMinBeds("");
  };

  const applyFilters = () => {
    setFilterVisible(false);
  };

  const filteredItems = useMemo(() => {
    return savedItems.filter((item) => {
      // availability
      if (availabilityFilter !== "all" && item.bedspaceStatus !== availabilityFilter) return false;
      // min beds
      if (minBeds) {
        const min = parseInt(minBeds, 10);
        if (!isNaN(min) && (typeof item.availableBeds !== "number" || item.availableBeds < min)) return false;
      }
      // services (assumes item.amenities or item.services)
      if (selectedServices.length > 0) {
        const amenities = item.amenities || item.services || [];
        const hasAll = selectedServices.every((s) => amenities.includes(s));
        if (!hasAll) return false;
      }
      // location / name query
      if (locationQuery) {
        const q = locationQuery.toLowerCase();
        const name = (item.name || "").toLowerCase();
        const distance = (item.distance || "").toLowerCase();
        if (!name.includes(q) && !distance.includes(q)) return false;
      }
      return true;
    });
  }, [savedItems, availabilityFilter, selectedServices, locationQuery, minBeds]);

  const removeSaved = async (id) => {
    try {
      await removeFromWishlist(parseInt(id, 10));
      setSavedItems(savedItems.filter((item) => item.id !== id));
    } catch (e) {
      console.error("Failed to remove from wishlist:", e);
      alert("Failed to remove from favorites");
    }
  };

  // Refresh handler to fetch updated saved hostels
  const onRefresh = async () => {
    try {
      setRefreshing(true);
      const res = await getWishlist();
      const hostels = Array.isArray(res?.data) ? res.data : [];
      // Transform backend data to match UI expectations
      const transformed = hostels.map(h => ({
        id: h.id.toString(),
        name: h.name || "Unknown Hostel",
        price: h.min_price || h.bedspace_price ? `K ${h.min_price || h.bedspace_price}` : "N/A",
        beds: h.total_bedspaces || h.room_count || 0,
        availableBeds: h.available_bedspaces || 0,
        rating: h.rating || 0,
        reviews: h.review_count || h.reviews || 0,
        distance: h.location || "Unknown",
        savedDate: "Recently",
        bedspaceStatus: h.available_bedspaces > 0 ? (h.available_bedspaces >= 3 ? "available" : "limited") : "full",
        image: Array.isArray(h.hostel_images) && h.hostel_images.length > 0 ? h.hostel_images[0] : null,
      }));
      setSavedItems(transformed);
    } catch (e) {
      console.error("Failed to refresh wishlist:", e);
      if (e.response?.status !== 404) {
        alert("Failed to refresh saved hostels");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const renderHostelCard = ({ item }) => (
    <TouchableOpacity
      style={[styles.hostelCard, { backgroundColor: colors.card, borderColor: colors.border }]}
      onPress={() => router.push({ pathname: "/(tenant)/Searchview", params: { id: item.id } })}
    >
      <View style={[styles.hostelImage, { backgroundColor: colors.inputBackground }]}>
        {item.image ? (
          <Image source={{ uri: item.image }} style={styles.coverImage} resizeMode="cover" />
        ) : (
          <Ionicons name="images-outline" size={32} color={colors.textMuted} />
        )}
      </View>

      <View style={styles.hostelInfo}>
        <View style={styles.hostelHeader}>
          <View style={styles.hostelTitleSection}>
            <Text style={[styles.hostelName, { color: colors.textDark }]}>{item.name}</Text>
            <Text style={[styles.savedDate, { color: colors.textMuted }]}>Saved {item.savedDate}</Text>
          </View>
          <TouchableOpacity
            style={styles.unsaveButton}
            onPress={(e) => {
              e.stopPropagation();
              removeSaved(item.id);
            }}
          >
            <Ionicons name="bookmark" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.priceRow}>
          <Text style={[styles.hostelPrice, { color: colors.primary }]}>{item.price}</Text>
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={14} color="#FFD700" />
            <Text style={[styles.ratingText, { color: colors.textMuted }]}>
              {item.rating} ({item.reviews})
            </Text>
          </View>
        </View>

        {/* Bedspace Status */}
        <View style={styles.bedspaceStatusRow}>
          <View style={[styles.bedspaceStatusBadge, { 
            backgroundColor: item.bedspaceStatus === "available" ? "#10b98120" : 
                            item.bedspaceStatus === "limited" ? "#f59e0b20" : "#ef444420"
          }]}>
            <Ionicons 
              name={item.bedspaceStatus === "available" ? "checkmark-circle" : 
                    item.bedspaceStatus === "limited" ? "warning" : "close-circle"} 
              size={12} 
              color={item.bedspaceStatus === "available" ? "#10b981" : 
                     item.bedspaceStatus === "limited" ? "#f59e0b" : "#ef4444"} 
            />
            <Text style={[styles.bedspaceStatusText, { 
              color: item.bedspaceStatus === "available" ? "#10b981" : 
                     item.bedspaceStatus === "limited" ? "#f59e0b" : "#ef4444"
            }]}>
              {item.bedspaceStatus === "available" ? `${item.availableBeds} bedspaces available` : 
               item.bedspaceStatus === "limited" ? `Only ${item.availableBeds} left` : 
               "No bedspaces available"}
            </Text>
          </View>
        </View>

        <View style={styles.hostelDetails}>
          <View style={styles.detailRow}>
            <Ionicons name="location-outline" size={14} color={colors.textMuted} />
            <Text style={[styles.detailText, { color: colors.textMuted }]}>
              {item.distance}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="bed-outline" size={14} color={colors.textMuted} />
            <Text style={[styles.detailText, { color: colors.textMuted }]}>
              {item.beds} total bedspaces
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.viewButton, { backgroundColor: colors.primary }]}
          onPress={() => router.push({ pathname: "/(tenant)/Searchview", params: { id: item.id } })}
        >
          <Text style={styles.viewButtonText}>View Details</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textDark }]}>Favourites</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {filteredItems.length} {filteredItems.length === 1 ? "hostel" : "hostels"} saved
          </Text>
        </View>
        <TouchableOpacity style={styles.filterButton} onPress={() => setFilterVisible(true)}>
          <Ionicons name="options-outline" size={24} color={colors.textDark} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 }}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={{ marginTop: 12, color: colors.textDark }}>{error}</Text>
        </View>
      ) : savedItems.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="bookmark-outline" size={64} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>No Saved Hostels</Text>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            Start saving hostels you're interested in to view them here later.
          </Text>
          <TouchableOpacity
            style={[styles.exploreButton, { backgroundColor: colors.primary }]}
            onPress={() => router.push("/Search")}
          >
            <Text style={styles.exploreButtonText}>Explore Hostels</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          renderItem={renderHostelCard}
          contentContainerStyle={[
            styles.listContainer,
            { paddingBottom: 100 + insets.bottom },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        />
      )}

      {/* Filter Modal */}
      <Modal
        visible={filterVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          // handle Android hardware back button
          setFilterVisible(false);
        }}
      >
        <TouchableWithoutFeedback
          onPress={() => {
            // tapping outside the sheet closes modal and dismisses keyboard
            Keyboard.dismiss();
            setFilterVisible(false);
          }}
        >
          <View style={[modalStyles.backdrop]}>
            {/* prevent backdrop press from closing when tapping inside sheet */}
            <TouchableWithoutFeedback>
              <View style={[modalStyles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[modalStyles.heading, { color: colors.textDark }]}>Filter Saved Hostels</Text>

                <Text style={[modalStyles.label, { color: colors.textMuted }]}>Availability</Text>
                <View style={modalStyles.row}>
                  {["all", "available", "limited", "full"].map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[
                        modalStyles.pill,
                        availabilityFilter === opt && { backgroundColor: colors.primary + "22", borderColor: colors.primary },
                      ]}
                      onPress={() => setAvailabilityFilter(opt)}
                    >
                      <Text style={{ color: availabilityFilter === opt ? colors.primary : colors.textMuted, textTransform: "capitalize" }}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={[modalStyles.label, { color: colors.textMuted, marginTop: 12 }]}>Services</Text>
                <View style={modalStyles.servicesWrap}>
                  {availableServices.map((svc) => {
                    const selected = selectedServices.includes(svc);
                    return (
                      <TouchableOpacity
                        key={svc}
                        onPress={() => toggleService(svc)}
                        style={[modalStyles.serviceItem, selected && { borderColor: colors.primary, backgroundColor: colors.primary + "12" }]}
                      >
                        <Text style={{ color: selected ? colors.primary : colors.textMuted }}>{svc}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[modalStyles.label, { color: colors.textMuted, marginTop: 12 }]}>Min available beds</Text>
                <TextInput
                  value={minBeds}
                  onChangeText={setMinBeds}
                  keyboardType="number-pad"
                  placeholder="e.g. 1"
                  placeholderTextColor={colors.textMuted}
                  style={[modalStyles.input, { borderColor: colors.border, color: colors.textDark }]}
                />

                <Text style={[modalStyles.label, { color: colors.textMuted, marginTop: 12 }]}>Location / Name</Text>
                <TextInput
                  value={locationQuery}
                  onChangeText={setLocationQuery}
                  placeholder="e.g. Lusaka, Zangalume"
                  placeholderTextColor={colors.textMuted}
                  style={[modalStyles.input, { borderColor: colors.border, color: colors.textDark }]}
                />

                <View style={modalStyles.actions}>
                  <TouchableOpacity style={[modalStyles.btn, { borderColor: colors.border }]} onPress={clearFilters}>
                    <Text style={{ color: colors.textDark }}>Clear</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[modalStyles.btnPrimary, { backgroundColor: colors.primary }]} onPress={applyFilters}>
                    <Text style={{ color: "#fff" }}>Apply</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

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
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20, // Increased
    paddingVertical: 16,
  },
  title: {
   fontSize: 26, // Larger title
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
  },
  filterButton: {
    padding: 8,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  hostelCard: {
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 16,
    overflow: "hidden",
  },
  hostelImage: {
    width: "100%",
    height: 180,
    justifyContent: "center",
    alignItems: "center",
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  hostelInfo: {
    padding: 16,
  },
  hostelHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  hostelTitleSection: {
    flex: 1,
  },
  hostelName: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 4,
  },
  savedDate: {
    fontSize: 12,
  },
  unsaveButton: {
    padding: 4,
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  hostelPrice: {
    fontSize: 20,
    fontWeight: "700",
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  ratingText: {
    fontSize: 14,
    marginLeft: 4,
  },
  hostelDetails: {
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  detailText: {
    fontSize: 14,
    marginLeft: 6,
  },
  viewButton: {
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  viewButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    paddingBottom: 100,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  exploreButton: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  exploreButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  bedspaceStatusRow: {
    marginBottom: 12,
  },
  bedspaceStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  bedspaceStatusText: {
    fontSize: 11,
    fontWeight: "600",
  },
});

const modalStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    padding: 16,
    borderWidth: 1,
  },
  heading: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  row: { flexDirection: "row", gap: 8, marginBottom: 8, flexWrap: "wrap" },
  pill: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: "transparent", marginRight: 6 },
  servicesWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  serviceItem: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "transparent", marginRight: 8, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 6 },
  actions: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  btn: { flex: 1, padding: 12, borderRadius: 8, alignItems: "center", borderWidth: 1, marginRight: 8 },
  btnPrimary: { flex: 1, padding: 12, borderRadius: 8, alignItems: "center" },
});