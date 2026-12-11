/**
 * @fileoverview Landlord Hostel Detail screen (`/(super_admin)/HostelDetails`).
 * Shows property imagery, occupancy/revenue metrics, embedded Google Map preview,
 * rules, terms, amenities, and accepted occupant list with edit navigation.
 */

import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  Image,
  ImageBackground,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { FormButton } from "../../components/FormControls";
import HostelMap from "../../components/HostelMap";
import { getHostelBlock, getLandlordApplications, deleteHostelBlock } from "../../lib/api";
import { showAlert, showConfirm } from "../../lib/dialogs";

const { width } = Dimensions.get("window");

export default function HostelDetails() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [hostel, setHostel] = useState(null);
  const [images, setImages] = useState([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [occupants, setOccupants] = useState([]);
  const [loadingOccupants, setLoadingOccupants] = useState(false);
  const scrollViewRef = useRef(null);
  const [mapSectionY, setMapSectionY] = useState(0);

  const scrollToMap = () => {
    scrollViewRef.current?.scrollTo({
      y: Math.max(0, mapSectionY - 12),
      animated: true,
    });
  };

  const fetchHostelData = useCallback(async () => {
    if (!id) {
      setError("Hostel id is missing");
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const blockId = parseInt(id, 10);
      const res = await getHostelBlock(blockId);
      const data = res?.data || null;
      setHostel(data);
      setImages(Array.isArray(data?.hostel_images) ? data.hostel_images : []);
      setCurrentImageIndex(0);

      // Fetch occupants
      fetchOccupants(blockId);
    } catch (e) {
      setError("Failed to load hostel details");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchHostelData();
  }, [fetchHostelData]);

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      fetchHostelData();
    }, [fetchHostelData])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchHostelData();
    } catch (e) {
      console.error('Error refreshing hostel:', e);
    } finally {
      setRefreshing(false);
    }
  }, [fetchHostelData]);

  const fetchOccupants = async (blockId, isCurrent = null) => {
    try {
      if (!isCurrent) setLoadingOccupants(true);
      const res = await getLandlordApplications({ block: blockId });
      if (isCurrent && !isCurrent()) return;
      const list = res?.data?.results || res?.data || [];
      const activeAndTenancies = (Array.isArray(list) ? list : []).filter((a) =>
        ["PAID", "ACCEPTED", "OFFERED"].includes((a.status || "").toUpperCase())
      );
      setOccupants(activeAndTenancies);
    } catch (e) {
      console.log("Failed to fetch occupants");
    } finally {
      if (!isCurrent) setLoadingOccupants(false);
    }
  };

  useAvailabilityRefresh(async (isCurrent) => {
    const blockId = Number(id);
    const [{ data }] = await Promise.all([
      getHostelBlock(blockId),
      fetchOccupants(blockId, isCurrent),
    ]);
    if (!isCurrent()) return;
    setHostel((current) => current?.id === data.id ? {
      ...current,
      available_bedspaces: data.available_bedspaces,
      occupied_bedspaces: data.occupied_bedspaces,
      occupancy_status: data.occupancy_status,
      has_vacancy: data.has_vacancy,
    } : current);
  }, Boolean(hostel?.id) && !loading && !error);


  const handleDeleteProperty = () => {
    if (!hostel) return;
    if (occupiedBedspaces > 0) {
      showAlert(
        "Cannot Delete Property",
        `This property currently has ${occupiedBedspaces} occupied bedspace(s). Resolve active tenancies first.`
      );
      return;
    }

    showConfirm(
      "Delete Property",
      `Are you sure you want to delete "${hostel.name}"? This action cannot be undone.`,
      async () => {
        try {
          await deleteHostelBlock(hostel.id);
          showAlert("Deleted", `"${hostel.name}" has been deleted.`, () =>
            router.replace("/(super_admin)/Hostels")
          );
        } catch (err) {
          showAlert(
            "Delete Failed",
            err?.response?.data?.detail ||
              "Unable to delete property. Ensure there are no active tenancies."
          );
        }
      },
      { confirmText: "Delete", cancelText: "Cancel", destructive: true }
    );
  };



  const parseList = (data) => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : [data];
      } catch {
        return [data];
      }
    }
    return [];
  };

  const nextImage = () => {
    if (!images.length) return;
    setCurrentImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = () => {
    if (!images.length) return;
    setCurrentImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const availableBedspaces = hostel?.available_bedspaces ?? 0;
  const totalBedspaces = hostel?.total_bedspaces ?? hostel?.bedspace_count ?? 0;
  const occupiedBedspaces = hostel?.occupied_bedspaces ?? Math.max(0, totalBedspaces - availableBedspaces);
  const occupancyRate = totalBedspaces > 0 ? Math.round((occupiedBedspaces / totalBedspaces) * 100) : 0;
  const occupancyBadge =
    totalBedspaces > 0 && availableBedspaces === 0
      ? { label: occupiedBedspaces >= totalBedspaces ? "Fully occupied" : "No vacancies", bg: "#ef444420", color: "#ef4444" }
      : occupiedBedspaces > 0
      ? { label: "Partially Occupied", bg: "#f59e0b20", color: "#f59e0b" }
      : { label: "Vacant", bg: "#10b98120", color: "#10b981" };

  return (
    <ResponsiveShell userType="super_admin">
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: 8 }]}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Hostel Details</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Manage rooms and beds"
              style={[styles.editBtn, { width: "auto", paddingHorizontal: 12, backgroundColor: colors.card }]}
              onPress={() => router.push({ pathname: "/RoomAssignments", params: { hostelId: id } })}
            >
              <Text style={{ color: colors.primary, fontWeight: "600" }}>Rooms and beds</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.editBtn, { backgroundColor: colors.card }]}
              onPress={() => router.push(`/(super_admin)/EditHostel?id=${id}`)}
            >
              <Ionicons name="pencil" size={18} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.editBtn, { backgroundColor: "#ef444418" }]}
              onPress={handleDeleteProperty}
            >
              <Ionicons name="trash-outline" size={18} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={{ marginTop: 12, color: colors.textDark }}>{error}</Text>
        </View>
      ) : !hostel ? (
        <View style={styles.center}>
          <Text style={{ color: colors.textDark }}>Hostel not found.</Text>
        </View>
      ) : (
        <ScrollView ref={scrollViewRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
          {/* Hero Image Section */}
          <View style={[styles.heroContainer, { backgroundColor: colors.inputBackground }]}>
            <TouchableOpacity style={[styles.navArrow, styles.leftArrow]} onPress={prevImage}>
              <Ionicons name="chevron-back" size={22} color={colors.textDark} />
            </TouchableOpacity>

            <View style={styles.imageInner}>
              {images.length > 0 ? (
                <Image
                  source={{ uri: images[currentImageIndex] }}
                  style={styles.image}
                  resizeMode="cover"
                />
              ) : (
                <Ionicons name="images-outline" size={48} color={colors.textMuted} />
              )}
            </View>

            <TouchableOpacity style={[styles.navArrow, styles.rightArrow]} onPress={nextImage}>
              <Ionicons name="chevron-forward" size={22} color={colors.textDark} />
            </TouchableOpacity>
          </View>

          <View style={styles.pagination}>
            {(images.length > 0 ? images : [1]).map((_, idx) => (
              <View
                key={idx}
                style={[styles.dot, { backgroundColor: idx === currentImageIndex ? colors.textDark : colors.border }]}
              />
            ))}
          </View>

          {/* Title & Location Section */}
          <View style={styles.section}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.textDark }]}>{hostel?.name}</Text>
              <View style={[styles.badge, { backgroundColor: occupancyBadge.bg }]}>
                <Text style={[styles.badgeText, { color: occupancyBadge.color }]}>{occupancyBadge.label}</Text>
              </View>
            </View>
            <View style={styles.locationRow}>
              <View style={styles.locationInfo}>
                <Ionicons name="location-outline" size={16} color={colors.textMuted} />
                <Text style={[styles.locationText, { color: colors.textMuted }]}>
                  {hostel?.location || "No location set"}
                </Text>
              </View>
              <TouchableOpacity onPress={scrollToMap}>
                <Text style={[styles.mapLink, { color: colors.primary }]}>View Map</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Stats Grid Card */}
          <View style={[styles.section, styles.statsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Overview</Text>
            <View style={styles.statsGrid}>
              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: colors.primary + "20" }]}>
                  <Ionicons name="home-outline" size={20} color={colors.primary} />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>{hostel?.room_count ?? 0}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Rooms</Text>
              </View>

              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: "#fbbf2415" }]}>
                  <Ionicons name="bed-outline" size={20} color="#fbbf24" />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>{totalBedspaces}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Total</Text>
              </View>

              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: "#10b98120" }]}>
                  <Ionicons name="checkmark-circle-outline" size={20} color="#10b981" />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>{availableBedspaces}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Available</Text>
              </View>

              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: "#ef444420" }]}>
                  <Ionicons name="people-outline" size={20} color="#ef4444" />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>{occupiedBedspaces}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Occupied</Text>
              </View>

              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: colors.primary + "20" }]}>
                  <Ionicons name="cash-outline" size={20} color={colors.primary} />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>K {hostel?.bedspace_price ?? 0}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Price</Text>
              </View>

              <View style={styles.statBlock}>
                <View style={[styles.statIcon, { backgroundColor: colors.primary + "20" }]}>
                  <Ionicons name="stats-chart-outline" size={20} color={colors.primary} />
                </View>
                <Text style={[styles.statValue, { color: colors.textDark }]}>{occupancyRate}%</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Occupancy</Text>
              </View>
            </View>
          </View>

          {/* Location & Google Maps Section */}
          <View
            style={styles.section}
            onLayout={(event) => setMapSectionY(event.nativeEvent.layout.y)}
          >
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Location & Map</Text>
            <HostelMap
              location={hostel?.location}
              hostelName={hostel?.name}
              latitude={hostel?.latitude}
              longitude={hostel?.longitude}
            />
          </View>

          {/* Features Section */}
          {!!hostel?.hostel_features && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Key Features</Text>
              <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.paragraph, { color: colors.textDark }]}>{hostel.hostel_features}</Text>
              </View>
            </View>
          )}

          {/* Rules Section */}
          {!!hostel?.rules && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Rules</Text>
              <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {parseList(hostel.rules).map((rule, idx) => (
                  <View key={idx} style={styles.listItem}>
                    <Text style={[styles.listNumber, { color: colors.textMuted }]}>{idx + 1}.</Text>
                    <Text style={[styles.listText, { color: colors.textDark }]}>{rule}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Terms Section */}
          {!!hostel?.hostel_terms && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Terms & Conditions</Text>
              <View style={[styles.infoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {parseList(hostel.hostel_terms).map((term, idx) => (
                  <View key={idx} style={styles.listItem}>
                    <Text style={[styles.listNumber, { color: colors.textMuted }]}>{idx + 1}.</Text>
                    <Text style={[styles.listText, { color: colors.textDark }]}>{term}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.section}>
            <FormButton label="Edit contract template" secondary onPress={() => router.push({
              pathname: "/(super_admin)/HostelContractTemplate", params: { id },
            })} />
          </View>

          {/* Tags/Features Section */}
          {hostel?.hostel_feature_tags && hostel.hostel_feature_tags.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Amenities</Text>
              <View style={styles.tagsRow}>
                {hostel.hostel_feature_tags.map((tag, idx) => (
                  <View key={idx} style={[styles.tag, { backgroundColor: colors.primary + "20" }]}>
                    <Ionicons name="checkmark-circle" size={12} color={colors.primary} />
                    <Text style={[styles.tagText, { color: colors.primary }]}>{tag}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Occupants & Tenancies Section */}
          <View style={styles.section}>
            <View style={styles.occupantsHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Tenancies & Active Requests</Text>
              <View style={[styles.occupantsBadge, { backgroundColor: colors.primary + "20" }]}>
                <Text style={[styles.occupantsBadgeText, { color: colors.primary }]}>{occupants.length}</Text>
              </View>
            </View>

            {loadingOccupants ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 12 }} />
            ) : occupants.length > 0 ? (
              <View style={styles.occupantsList}>
                {occupants.map((occupant, idx) => {
                  const applicantName = occupant.applicant?.name || occupant.applicant_name || occupant.applicant?.email || "Tenant";
                  const applicantEmail = occupant.applicant?.email || "No email";
                  const applicantPhone = occupant.applicant?.phone || "No phone";
                  const isPaid = (occupant.status || "").toUpperCase() === "PAID";
                  return (
                    <TouchableOpacity 
                      key={occupant.id || idx} 
                      style={[styles.occupantCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                      onPress={() => occupant.id && router.push(`/(super_admin)/ApplicationDetails?id=${occupant.id}`)}
                    >
                      <View style={styles.occupantLeft}>
                        <View style={[styles.occupantAvatar, { backgroundColor: colors.primary }]}>
                          <Text style={styles.occupantAvatarText}>
                            {applicantName.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.occupantInfo}>
                          <Text style={[styles.occupantName, { color: colors.textDark }]}>
                            {applicantName}
                          </Text>
                          <Text style={[styles.occupantDetail, { color: colors.textMuted }]}>
                            {applicantEmail} • {applicantPhone}
                          </Text>
                          {occupant.contract_start_date || occupant.contract_end_date ? (
                            <Text style={[styles.occupantDetail, { color: colors.primary }]}>
                              Lease: {occupant.contract_start_date || "TBD"} → {occupant.contract_end_date || "TBD"}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.occupantRight}>
                        <View style={[styles.statusBadgeSmall, { backgroundColor: isPaid ? "#10b98120" : "#3b82f620" }]}>
                          <Text style={[styles.statusBadgeTextSmall, { color: isPaid ? "#10b981" : "#3b82f6" }]}>
                            {occupant.status_display || occupant.status}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="people-outline" size={32} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>No active or pending tenancies — property is vacant</Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}
      </View>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backBtn: {
    padding: 6,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  editBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  
  heroContainer: {
    marginHorizontal: 16,
    marginTop: 8,
    height: 240,
    borderRadius: 20,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    position: "relative",
  },
  imageInner: { flex: 1, width: "100%", justifyContent: "center", alignItems: "center" },
  image: { width: "100%", height: "100%" },
  navArrow: {
    position: "absolute",
    padding: 8,
    zIndex: 1,
    top: "45%",
  },
  leftArrow: { left: 10 },
  rightArrow: { right: 10 },
  
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 12,
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  
  section: { paddingHorizontal: 16, marginBottom: 20 },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  title: { fontSize: 26, fontWeight: "800" },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  locationRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  locationInfo: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 },
  locationText: { fontSize: 14, flexShrink: 1 },
  mapLink: { fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  
  statsCard: { borderWidth: 1, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 12 },
  statsGrid: { 
    flexDirection: "row", 
    flexWrap: "wrap", 
    gap: 12,
    justifyContent: "space-between",
  },
  statBlock: { 
    width: (width - 16 * 2 - 12 * 2) / 3,
    alignItems: "center",
    gap: 6,
  },
  statIcon: { 
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  statValue: { fontSize: 16, fontWeight: "700" },
  statLabel: { fontSize: 11, fontWeight: "500" },
  
  sectionTitle: { fontSize: 16, fontWeight: "700", marginBottom: 12 },
  
  infoCard: { 
    borderWidth: 1, 
    borderRadius: 12, 
    padding: 12,
  },
  paragraph: { fontSize: 14, lineHeight: 20 },
  listItem: {
    flexDirection: 'row',
    marginBottom: 10,
    gap: 8,
  },
  listNumber: {
    fontSize: 14,
    fontWeight: '600',
    minWidth: 25,
  },
  listText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
  },
  
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  tag: { 
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12, 
    paddingVertical: 6, 
    borderRadius: 16,
    gap: 4,
  },
  tagText: { fontSize: 12, fontWeight: "600" },

  // Occupants Section
  occupantsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  occupantsBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  occupantsBadgeText: {
    fontSize: 13,
    fontWeight: "800",
  },
  occupantsList: {
    gap: 10,
  },
  occupantCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  occupantLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  occupantAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  occupantAvatarText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  occupantInfo: {
    flex: 1,
    gap: 2,
  },
  occupantName: {
    fontSize: 14,
    fontWeight: "700",
  },
  occupantDetail: {
    fontSize: 11,
  },
  occupantRight: {
    alignItems: "center",
  },
  statusBadgeSmall: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeTextSmall: {
    fontSize: 10,
    fontWeight: "700",
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 32,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    fontSize: 13,
    fontWeight: "500",
  },
});
