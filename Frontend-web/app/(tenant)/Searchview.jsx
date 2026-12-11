/**
 * @fileoverview Tenant Hostel Detail screen (`/(tenant)/Searchview`).
 * Displays hostel photos, pricing, availability stats, amenities, embedded Google Map
 * with directions, wishlist toggle, and navigation into the application flow.
 */

import React, { useCallback, useState, useRef } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Dimensions, ActivityIndicator, Image, Alert } from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import HostelReviews from "../../components/HostelReviews";
import HostelMap from "../../components/HostelMap";
import { getHostelBlock, getHostelBlocks, addToWishlist, removeFromWishlist } from "../../lib/api";

const { width } = Dimensions.get('window');

export default function SearchView() {
  const { id } = useLocalSearchParams();
  return <HostelDetails key={id} id={id} />;
}

function HostelDetails({ id }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [images, setImages] = useState([]);
  const [failedImages, setFailedImages] = useState([]);
  const [hostel, setHostel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [availabilityStale, setAvailabilityStale] = useState(false);
  const [savingToWishlist, setSavingToWishlist] = useState(false);
  const scrollViewRef = useRef(null);
  const [detailsY, setDetailsY] = useState(0);
  const [mapSectionY, setMapSectionY] = useState(0);
  const [reviewsY, setReviewsY] = useState(0);
  const reviewHostelId = hostel?.id;
  const updateReviewSummary = useCallback((summary) => {
    setHostel((current) => current?.id === reviewHostelId ? { ...current, ...summary } : current);
  }, [reviewHostelId]);

  const scrollToMap = () => {
    scrollViewRef.current?.scrollTo({
      y: Math.max(0, detailsY + mapSectionY - 12),
      animated: true,
    });
  };

  const nextImage = () => {
    setCurrentImageIndex((prev) => (prev + 1) % images.length);
  };

  const prevImage = () => {
    setCurrentImageIndex((prev) => (prev - 1 + images.length) % images.length);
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

  useFocusEffect(useCallback(() => {
    let active = true;
    async function fetchData() {
      try {
        setLoading(true);
        setError(null);

        let blockId = id ? parseInt(id, 10) : null;

        // If no id provided, fall back to first block
        if (!blockId) {
          const listRes = await getHostelBlocks();
          if (!active) return;
          const first = Array.isArray(listRes?.data) ? listRes.data[0] : null;
          if (!first) {
            setError("No hostels available.");
            return;
          }
          blockId = first.id;
        }

        // Fetch detailed block info
        const detailRes = await getHostelBlock(blockId);
        if (!active) return;
        const data = detailRes?.data;
        if (!data?.id) {
          setError("Failed to load hostel details.");
          return;
        }
        setHostel(data);
        setAvailabilityStale(false);
        const imgs = Array.isArray(data?.hostel_images) ? data.hostel_images : [];
        setImages(imgs);
        setCurrentImageIndex(0);
        setFailedImages([]);
        // Set saved state from backend - always sync with actual wishlist status
        setIsSaved(!!data?.is_in_wishlist);
      } catch (e) {
        if (active) setError("Failed to load hostel details.");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchData();
    return () => { active = false; };
  }, [id]));

  useAvailabilityRefresh(async (isCurrent) => {
    const blockId = hostel.id;
    try {
      const { data } = await getHostelBlock(blockId);
      if (!isCurrent()) return;
      setAvailabilityStale(false);
      setHostel((current) => current?.id === data.id ? {
        ...current,
        available_bedspaces: data.available_bedspaces,
        has_vacancy: data.has_vacancy,
      } : current);
    } catch (failure) {
      if (!isCurrent()) return;
      setAvailabilityStale(true);
      if (failure.response?.status === 404) {
        setHostel((current) => current?.id === blockId ? null : current);
        setError("This hostel is no longer available.");
      }
    }
  }, Boolean(hostel?.id) && !loading && !error);

  const currentImage = images[currentImageIndex];
  const canNavigatePhotos = images.length > 1;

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
      <ScrollView ref={scrollViewRef} style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={[styles.imageContainer, { backgroundColor: colors.inputBackground }]}>
          <View style={styles.imagePlaceholder}>
            {currentImage && !failedImages.includes(currentImage) ? (
              <Image
                key={currentImage}
                source={{ uri: currentImage }}
                accessibilityLabel={`Hostel photo ${currentImageIndex + 1} of ${images.length}`}
                style={styles.hostelPhoto}
                resizeMode="cover"
                onError={() => setFailedImages((failed) => [...failed, currentImage])}
              />
            ) : (
              <>
                <Ionicons name="images-outline" size={48} color={colors.textMuted} />
                <Text style={[styles.photoStatus, { color: colors.textMuted }]}>
                  {currentImage ? "This photo is unavailable." : "No photos added yet."}
                </Text>
              </>
            )}
          </View>
          {canNavigatePhotos && (
            <>
              <TouchableOpacity
                style={[styles.navArrow, styles.leftArrow]}
                accessibilityRole="button"
                accessibilityLabel="Previous hostel photo"
                onPress={prevImage}
              >
                <Ionicons name="chevron-back" size={24} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navArrow, styles.rightArrow]}
                accessibilityRole="button"
                accessibilityLabel="Next hostel photo"
                onPress={nextImage}
              >
                <Ionicons name="chevron-forward" size={24} color="#fff" />
              </TouchableOpacity>
            </>
          )}
        </View>

        {canNavigatePhotos && (
          <View style={styles.pagination}>
            {images.map((_, index) => (
              <View
                key={index}
                style={[
                  styles.dot,
                  { backgroundColor: index === currentImageIndex ? colors.textDark : colors.border },
                ]}
              />
            ))}
          </View>
        )}

        {/* Hostel Details */}
        <View
          style={styles.detailsContainer}
          onLayout={(event) => setDetailsY(event.nativeEvent.layout.y)}
        >
          {/* Name and Price Row */}
          <View style={styles.namePriceRow}>
            <View style={styles.nameSection}>
              <Text style={[styles.name, { color: colors.textDark }]}>{hostel?.name || 'Hostel'}</Text>
              <TouchableOpacity
                style={styles.ratingRow}
                accessibilityRole="button"
                accessibilityLabel="Read tenant reviews"
                onPress={() => scrollViewRef.current?.scrollTo({ y: detailsY + reviewsY, animated: true })}
              >
                <View style={styles.stars}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Ionicons
                      key={star}
                      name={star <= Math.round(hostel?.rating ?? 0) ? "star" : "star-outline"}
                      size={16}
                      color="#FFD700"
                    />
                  ))}
                </View>
                <Text style={[styles.ratingText, { color: colors.textDark }]}>
                  {hostel?.review_count
                    ? `${Number(hostel.rating).toFixed(1)} (${hostel.review_count} ${hostel.review_count === 1 ? "review" : "reviews"})`
                    : "No reviews yet"}
                </Text>
              </TouchableOpacity>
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
            <TouchableOpacity onPress={scrollToMap}>
              <Text style={[styles.mapLink, { color: colors.primary }]}>View Map</Text>
            </TouchableOpacity>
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
            <Text style={[styles.bedspacesText, { color: colors.textMuted }]}>{hostel?.available_bedspaces ?? 0} bedspaces available{availabilityStale ? " (last reported)" : ""}</Text>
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

          {reviewHostelId && (
            <View onLayout={(event) => setReviewsY(event.nativeEvent.layout.y)}>
              <HostelReviews key={reviewHostelId} hostelId={reviewHostelId} onSummary={updateReviewSummary} />
            </View>
          )}

          {/* Location & Google Maps Section */}
          <View
            style={styles.mapSection}
            onLayout={(event) => setMapSectionY(event.nativeEvent.layout.y)}
          >
            <Text style={[styles.amenitiesTitle, { color: colors.textDark }]}>Location & Map</Text>
            <HostelMap
              location={hostel?.location}
              hostelName={hostel?.name}
              latitude={hostel?.latitude}
              longitude={hostel?.longitude}
            />
          </View>
        </View>
      </ScrollView>
      )}

      {!loading && !error && hostel && (
        <View style={[styles.actionButtons, { paddingBottom: insets.bottom + 12, backgroundColor: colors.background, borderTopColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.applyButton, { backgroundColor: hostel.has_vacancy ? colors.primary : colors.inputBackground }]}
            disabled={!hostel.has_vacancy}
            onPress={() => router.push({ pathname: "/(tenant)/Applicationtype", params: { id: hostel.id } })}
          >
            <Text style={[styles.applyButtonText, !hostel.has_vacancy && { color: colors.textMuted }]}>
              {hostel.has_vacancy ? "Apply" : "No vacancies"}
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
    borderRadius: 20,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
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
    alignSelf: "stretch",
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 25,
    overflow: "hidden",
  },
  hostelPhoto: { width: "100%", height: "100%" },
  photoStatus: { marginTop: 8, fontSize: 14 },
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
  mapSection: {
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
});
