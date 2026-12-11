/*
Overview:
- Tenant screen showing search results/detail view.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Displays results and allows further actions; routed via Expo Router.
*/

import React, { useEffect, useState, useCallback } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Dimensions, ActivityIndicator, Image, Alert, Modal } from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { getHostelBlock, getHostelBlocks, addToWishlist, removeFromWishlist, getMyApplications } from "../../services/api";

const { width } = Dimensions.get('window');

export default function SearchView() {
  const router = useRouter();
  const { id, min_price, available_bedspaces, showcase } = useLocalSearchParams();
  const isShowcase = showcase === "true";
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [images, setImages] = useState([]);
  const [hostel, setHostel] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [savingToWishlist, setSavingToWishlist] = useState(false);
  const [hasApplied, setHasApplied] = useState(false);
  const [hasPaidSpace, setHasPaidSpace] = useState(false);
  const [existingApplication, setExistingApplication] = useState(null);
  const [touchStartX, setTouchStartX] = useState(null);
  const [fullscreenImageIndex, setFullscreenImageIndex] = useState(0);
  const [showFullscreenImage, setShowFullscreenImage] = useState(false);
  const [fullscreenTouchStartX, setFullscreenTouchStartX] = useState(null);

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

  const nextImage = () => {
    if (!images || images.length <= 1) return;
    setCurrentImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = () => {
    if (!images || images.length <= 1) return;
    setCurrentImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleSwipeStart = (event) => {
    setTouchStartX(event?.nativeEvent?.pageX ?? null);
  };

  const handleSwipeEnd = (event) => {
    const endX = event?.nativeEvent?.pageX;
    if (touchStartX == null || typeof endX !== "number") return;

    const deltaX = endX - touchStartX;
    const SWIPE_THRESHOLD = 40;

    if (Math.abs(deltaX) < SWIPE_THRESHOLD) return;

    if (deltaX < 0) {
      nextImage();
    } else {
      prevImage();
    }
  };

  const openFullscreenImage = () => {
    setFullscreenImageIndex(currentImageIndex);
    setShowFullscreenImage(true);
  };

  const closeFullscreenImage = () => {
    setShowFullscreenImage(false);
  };

  const nextFullscreenImage = () => {
    if (!images || images.length <= 1) return;
    setFullscreenImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevFullscreenImage = () => {
    if (!images || images.length <= 1) return;
    setFullscreenImageIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleFullscreenSwipeStart = (event) => {
    setFullscreenTouchStartX(event?.nativeEvent?.pageX ?? null);
  };

  const handleFullscreenSwipeEnd = (event) => {
    const endX = event?.nativeEvent?.pageX;
    if (fullscreenTouchStartX == null || typeof endX !== "number") return;

    const deltaX = endX - fullscreenTouchStartX;
    const SWIPE_THRESHOLD = 40;

    if (Math.abs(deltaX) < SWIPE_THRESHOLD) return;

    if (deltaX < 0) {
      nextFullscreenImage();
    } else {
      prevFullscreenImage();
    }
  };

  const toggleWishlist = async () => {
    if (!hostel?.id) return;
    
    setSavingToWishlist(true);
    try {
      if (isSaved) {
        // Remove from wishlist
        await removeFromWishlist(hostel.id);
        setIsSaved(false);
        Alert.alert('Removed', 'Hostel removed from your favorites');
      } else {
        // Add to wishlist
        await addToWishlist(hostel.id);
        setIsSaved(true);
        Alert.alert('Saved', 'Hostel added to your favorites');
      }
    } catch (e) {
      Alert.alert('Error', isSaved ? 'Failed to remove from favorites' : 'Failed to save hostel');
      console.error(e);
    } finally {
      setSavingToWishlist(false);
    }
  };

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      let blockId = id ? parseInt(id, 10) : null;

        // If no id provided, fall back to first block
        if (!blockId) {
          const listRes = await getHostelBlocks();
          const first = Array.isArray(listRes?.data) ? listRes.data[0] : null;
          if (!first) {
            setError("No hostels available.");
            setLoading(false);
            return;
          }
          blockId = first.id;
          setStats(first);
        } else {
          // Use passed-through params if available to avoid refetch
          if (min_price !== undefined || available_bedspaces !== undefined) {
            setStats({
              id: blockId,
              min_price: min_price ? parseFloat(min_price) : null,
              available_bedspaces: available_bedspaces ? parseInt(available_bedspaces, 10) : 0,
            });
          } else {
            // Otherwise fetch aggregated stats for the block from list endpoint
            const listRes = await getHostelBlocks();
            const found = Array.isArray(listRes?.data) ? listRes.data.find((b) => b.id === blockId) : null;
            if (found) setStats(found);
          }
        }

        // Fetch detailed block info
        const detailRes = await getHostelBlock(blockId);
        const data = detailRes?.data || null;
        setHostel(data);
        const imgs = Array.isArray(data?.hostel_images) ? data.hostel_images : [];
        setImages(imgs);

        // Check if user has already applied to this hostel or has a paid space
        try {
          const applicationsRes = await getMyApplications();
          const applications = Array.isArray(applicationsRes?.data) ? applicationsRes.data : [];
          
          // Check if user has any PAID application
          const paidApp = applications.find(app => app.status?.toUpperCase() === 'PAID');
          if (paidApp) {
            setHasPaidSpace(true);
          }
          
          // Check if user has already applied to this specific hostel
          const existingApp = applications.find(app => app.block_id === blockId && 
            ['PENDING', 'OFFERED', 'ACCEPTED'].includes(app.status?.toUpperCase()));
          
          if (existingApp) {
            setHasApplied(true);
            setExistingApplication(existingApp);
          }
        } catch (e) {
          console.error("Failed to check existing applications:", e);
        }
        // Set saved state from backend - always sync with actual wishlist status
        setIsSaved(!!data?.is_in_wishlist);
      } catch (e) {
        setError("Failed to load hostel details.");
    } finally {
      setLoading(false);
    }
  }, [id, min_price, available_bedspaces]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      {/* Header with Close Button */}
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.closeButton}
          onPress={() => router.back()}
        >
          <Ionicons name="close" size={24} color={colors.textDark} />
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
      ) : (
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Image Carousel */}
        <View style={[styles.imageContainer, { backgroundColor: colors.inputBackground }]}>
          <TouchableOpacity style={[styles.navArrow, styles.leftArrow]} onPress={prevImage}>
            <Ionicons name="chevron-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          
          <View
            style={styles.imagePlaceholder}
            onStartShouldSetResponder={() => true}
            onResponderGrant={handleSwipeStart}
            onResponderRelease={handleSwipeEnd}
            onTouchEnd={openFullscreenImage}
          >
            {images && images.length > 0 ? (
              <Image source={{ uri: images[currentImageIndex] }} style={{ width: '100%', height: '100%', borderRadius: 20 }} resizeMode="cover" />
            ) : (
              <Ionicons name="images-outline" size={48} color={colors.textMuted} />
            )}
          </View>
          
          <TouchableOpacity style={[styles.navArrow, styles.rightArrow]} onPress={nextImage}>
            <Ionicons name="chevron-forward" size={24} color={colors.textDark} />
          </TouchableOpacity>
        </View>

        {/* Pagination Dots */}
        <View style={styles.pagination}>
          {(images && images.length > 0 ? images : [1,2,3,4]).map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                { backgroundColor: index === currentImageIndex ? colors.textDark : colors.border }
              ]}
            />
          ))}
        </View>

        {/* Hostel Details */}
        <View style={styles.detailsContainer}>
          {/* Name and Price Row */}
          <View style={styles.namePriceRow}>
            <View style={styles.nameSection}>
              <Text style={[styles.name, { color: colors.textDark }]}>{hostel?.name || 'Hostel'}</Text>
              <View style={styles.ratingRow}>
                <View style={styles.stars}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Ionicons
                      key={star}
                      name={star <= (hostel?.rating || 0) ? "star" : "star-outline"}
                      size={16}
                      color="#FFD700"
                    />
                  ))}
                </View>
                <Text style={[styles.ratingText, { color: colors.textDark }]}>
                  {hostel?.rating?.toFixed(1) ?? '0.0'} <Text style={[styles.reviewsLink, { color: colors.primary }]}>({hostel?.review_count ?? 0} reviews)</Text>
                </Text>
              </View>
            </View>
            <View style={styles.priceSection}>
              <Text style={[styles.price, { color: colors.textDark }]}>{hostel?.bedspace_price ? `K ${hostel.bedspace_price}` : 'N/A'}</Text>
              <Text style={[styles.priceSubtext, { color: colors.textMuted }]}>min price - per month</Text>
              <Text style={[styles.priceHelper, { color: colors.textMuted }]}>(may vary for other bedspaces)</Text>
            </View>
          </View>

          {/* Location */}
          <View style={styles.locationRow}>
            <View style={styles.locationInfo}>
              <Ionicons name="location-outline" size={16} color={colors.textMuted} />
              <Text style={[styles.locationText, { color: colors.textMuted }]}>{hostel?.location || 'Unknown location'}</Text>
            </View>
            <TouchableOpacity>
              <Text style={[styles.mapLink, { color: colors.primary }]}>View Map</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.bedspacesRow, { marginTop: 6 }]}> 
            <Ionicons name="people-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.bedspacesText, { color: colors.textMuted }]}>
              {getGenderLabel(hostel?.gender_policy ?? hostel?.gender_policy_label)}
            </Text>
          </View>

          {/* Feature Tags */}
          <View style={styles.tagsContainer}>
            {(Array.isArray(hostel?.hostel_feature_tags) ? hostel.hostel_feature_tags : [])
              .slice(0, 6)
              .map((tag, i) => (
                <View key={i} style={[styles.tag, { backgroundColor: colors.inputBackground }]}>
                  <Text style={[styles.tagText, { color: colors.textDark }]}>{tag}</Text>
                </View>
              ))}
          </View>

          {/* Bedspaces */}
          <View style={styles.bedspacesRow}>
            <Ionicons name="bed-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.bedspacesText, { color: colors.textMuted }]}>{stats?.available_bedspaces ?? 0} bedspaces available</Text>
          </View>

          {/* Total Bedspaces */}
          <View style={styles.bedspacesRow}>
            <Ionicons name="layers-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.bedspacesText, { color: colors.textMuted }]}>{hostel?.total_bedspaces ?? 0} total bedspaces</Text>
          </View>

          {/* Number of Rooms */}
          <View style={[styles.bedspacesRow, { marginBottom: 20 }]}>
            <Ionicons name="home-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.bedspacesText, { color: colors.textMuted }]}>{hostel?.room_count ?? 0} rooms</Text>
          </View>

          {/* Amenities List */}
          <View style={styles.amenitiesContainer}>
            <Text style={[styles.amenitiesTitle, { color: colors.textDark }]}>Key Features:</Text>
            <View style={styles.amenitiesList}>
              {hostel?.hostel_features ? (
                <Text style={[styles.amenityItem, { color: colors.textDark }]}>{hostel.hostel_features}</Text>
              ) : (
                <Text style={[styles.amenityItem, { color: colors.textMuted }]}>No features listed</Text>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
      )}

      {/* Bottom Action Buttons - Hidden in Showcase Mode */}
      {!isShowcase && (
        <View style={[styles.actionButtons, { paddingBottom: insets.bottom + 12, backgroundColor: colors.background, borderTopColor: colors.border }]}>
          <TouchableOpacity 
            style={[styles.applyButton, { backgroundColor: hasPaidSpace || hasApplied ? colors.inputBackground : colors.primary }]}
            onPress={() => {
              if (!hasPaidSpace && !hasApplied) {
                router.push({ pathname: "/Applicationtype", params: { id: hostel?.id } });
              }
            }}
            disabled={hasPaidSpace || hasApplied}
          >
            <Text style={[styles.applyButtonText, { color: hasPaidSpace || hasApplied ? colors.textMuted : "#fff" }]}>
              {hasPaidSpace ? "Space Already Booked" : hasApplied ? "Already Applied To" : "Apply"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.saveButton, { backgroundColor: isSaved ? colors.primary : colors.inputBackground }]}
            onPress={toggleWishlist}
            disabled={savingToWishlist}
          >
            <Ionicons 
              name={isSaved ? "bookmark" : "bookmark-outline"} 
              size={24} 
              color={isSaved ? "#fff" : colors.textDark} 
            />
        </TouchableOpacity>
        </View>
      )}

      {/* Fullscreen Image Viewer Modal */}
      <Modal
        visible={showFullscreenImage}
        transparent={true}
        animationType="fade"
        onRequestClose={closeFullscreenImage}
      >
        <View style={styles.fullscreenContainer}>
          {/* Close Button */}
          <TouchableOpacity
            style={styles.fullscreenCloseButton}
            onPress={closeFullscreenImage}
          >
            <Ionicons name="close-circle" size={40} color="#fff" />
          </TouchableOpacity>

          {/* Main Image with Swipe */}
          <View
            style={styles.fullscreenImageWrapper}
            onStartShouldSetResponder={() => true}
            onResponderGrant={handleFullscreenSwipeStart}
            onResponderRelease={handleFullscreenSwipeEnd}
          >
            {images && images.length > 0 ? (
              <Image
                source={{ uri: images[fullscreenImageIndex] }}
                style={styles.fullscreenImage}
                resizeMode="contain"
              />
            ) : null}
          </View>

          {/* Navigation Arrows */}
          {images && images.length > 1 && (
            <>
              <TouchableOpacity
                style={[styles.fullscreenNavArrow, styles.fullscreenLeftArrow]}
                onPress={prevFullscreenImage}
              >
                <Ionicons name="chevron-back" size={32} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fullscreenNavArrow, styles.fullscreenRightArrow]}
                onPress={nextFullscreenImage}
              >
                <Ionicons name="chevron-forward" size={32} color="#fff" />
              </TouchableOpacity>
            </>
          )}

          {/* Pagination Info */}
          {images && images.length > 1 && (
            <View style={styles.fullscreenPaginationInfo}>
              <Text style={styles.fullscreenPaginationText}>
                {fullscreenImageIndex + 1} / {images.length}
              </Text>
            </View>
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
  header: {
    flexDirection: "row",
    justifyContent: "flex-start",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 16,
  },
  closeButton: {
    padding: 1,
    bottom:30,
    
  },
  scrollView: {
    flex: 1,
  },
  imageContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 250,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 25,
    position: "relative",
  },
  navArrow: {
    position: "absolute",
    padding: 8,
    zIndex: 1,
  },
  leftArrow: {
    left: 8,
  },
  rightArrow: {
    right: 8,
  },
  imagePlaceholder: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  pagination: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 4,
  },
  detailsContainer: {
    paddingHorizontal: 16,
    paddingBottom: 100, // Space for action buttons
  },
  namePriceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  nameSection: {
    flex: 1,
  },
  priceSection: {
    alignItems: "flex-end",
  },
  name: {
    fontSize: 24,
    fontWeight: "bold",
    marginBottom: 8,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  stars: {
    flexDirection: "row",
    marginRight: 8,
  },
  ratingText: {
    fontSize: 14,
  },
  reviewsLink: {
    textDecorationLine: "underline",
  },
  price: {
    fontSize: 24,
    fontWeight: "bold",
  },
  priceSubtext: {
    fontSize: 12,
    marginTop: 2,
  },
  priceHelper: {
    fontSize: 11,
    marginTop: 1,
    fontStyle: "italic",
  },
  locationRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  locationInfo: {
    flexDirection: "row",
    alignItems: "center",
  },
  locationText: {
    fontSize: 14,
    marginLeft: 4,
  },
  mapLink: {
    fontSize: 14,
    textDecorationLine: "underline",
  },
  tagsContainer: {
    flexDirection: "row",
    marginBottom: 16,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
  },
  tagText: {
    fontSize: 12,
    fontWeight: "500",
  },
  bedspacesRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  bedspacesText: {
    fontSize: 14,
    marginLeft: 4,
  },
  amenitiesContainer: {
    marginBottom: 20,
  },
  amenitiesTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 8,
  },
  amenitiesList: {
    paddingLeft: 8,
  },
  amenityItem: {
    fontSize: 14,
    marginBottom: 4,
    lineHeight: 20,
  },
  actionButtons: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  applyButton: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    marginRight: 12,
  },
  applyButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  saveButton: {
    width: 56,
    height: 56,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  fullscreenContainer: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.95)",
    justifyContent: "center",
    alignItems: "center",
  },
  fullscreenImageWrapper: {
    flex: 1,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  fullscreenImage: {
    width: "100%",
    height: "100%",
  },
  fullscreenCloseButton: {
    position: "absolute",
    top: 50,
    right: 20,
    zIndex: 10,
  },
  fullscreenNavArrow: {
    position: "absolute",
    padding: 12,
    zIndex: 5,
  },
  fullscreenLeftArrow: {
    left: 20,
    top: "50%",
    marginTop: -16,
  },
  fullscreenRightArrow: {
    right: 20,
    top: "50%",
    marginTop: -16,
  },
  fullscreenPaginationInfo: {
    position: "absolute",
    bottom: 30,
    alignSelf: "center",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  fullscreenPaginationText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
});
