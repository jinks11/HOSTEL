import React, { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Linking,
  Alert,
} from "react-native";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";
import { readHostelPin } from "../lib/hostelCoordinates";

/**
 * Builds a single search query string for Google Maps from a hostel name and location.
 *
 * @param {string} [location] - Street address, area, or city of the hostel.
 * @param {string} [hostelName] - Optional hostel name to improve pin accuracy.
 * @returns {string} Trimmed search query, or an empty string if neither value is present.
 */
export function buildMapQuery(location, hostelName) {
  const parts = [hostelName, location]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);
  return parts.join(", ");
}

/**
 * Resolves the Google Maps embed URL for a location query.
 * Uses the official Google Maps Embed API v1 when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`
 * (or `expo.extra.googleMapsApiKey`) is configured, and falls back to the keyless
 * Google Maps embed URL so maps still render in local/MVP environments.
 *
 * @param {string} query - Location query string.
 * @returns {string} Embeddable Google Maps URL.
 */
export function getGoogleMapsEmbedUrl(query) {
  const encoded = encodeURIComponent(query);
  const apiKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    Constants.expoConfig?.extra?.googleMapsApiKey ||
    "";

  if (apiKey) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(
      apiKey
    )}&q=${encoded}`;
  }

  return `https://maps.google.com/maps?q=${encoded}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
}

/**
 * Builds a Google Maps search link for opening the location externally.
 *
 * @param {string} query - Location query string.
 * @returns {string} External Google Maps search URL.
 */
export function getGoogleMapsSearchUrl(query) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Builds a Google Maps directions link with the hostel set as the destination.
 *
 * @param {string} query - Destination query string.
 * @returns {string} External Google Maps directions URL.
 */
export function getGoogleMapsDirectionsUrl(query) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

/**
 * Displays an embedded Google Map for a hostel along with external "Open Map"
 * and "Directions" deep links. Uses a standard HTML `<iframe>` on web and
 * `react-native-webview` on native platforms so no native Maps SDK rebuild is required.
 *
 * @param {object} props
 * @param {string} [props.location] - Hostel location string.
 * @param {string} [props.hostelName] - Hostel name used to refine the map pin.
 * @param {number} [props.height=240] - Height in pixels for the embedded map frame.
 */
export default function HostelMap({ location, hostelName, latitude, longitude, height = 240 }) {
  const { colors } = useTheme();

  const { pin } = readHostelPin(latitude, longitude);
  const query = pin ? `${pin.latitude},${pin.longitude}` : buildMapQuery(location, hostelName);

  const embedUrl = useMemo(
    () => (query ? getGoogleMapsEmbedUrl(query) : ""),
    [query]
  );

  const openExternalMap = async (url) => {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert("Unavailable", "Could not open Google Maps on this device.");
      }
    } catch (err) {
      console.error("Failed to open Google Maps URL:", err);
      Alert.alert("Error", "Unable to open Google Maps.");
    }
  };

  if (!query) {
    return (
      <View
        style={[
          styles.emptyCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Ionicons name="map-outline" size={28} color={colors.textMuted} />
        <Text style={[styles.emptyTitle, { color: colors.textDark }]}>
          Location Unavailable
        </Text>
        <Text style={[styles.emptySubtext, { color: colors.textMuted }]}>
          No street address or area has been set for this hostel yet.
        </Text>
      </View>
    );
  }

  const renderEmbeddedMap = () => {
    if (Platform.OS === "web") {
      return (
        <iframe
          title={`Map of ${hostelName || location}`}
          src={embedUrl}
          style={{
            width: "100%",
            height: `${height}px`,
            border: 0,
            display: "block",
          }}
          loading="lazy"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
        />
      );
    }

    // Lazy-require WebView only on native so web bundles do not pull in native-only modules.
    const { WebView } = require("react-native-webview");
    return (
      <WebView
        source={{ uri: embedUrl }}
        style={{ width: "100%", height }}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
      />
    );
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.locationMeta}>
          <Ionicons name="location-sharp" size={18} color={colors.primary} />
          <Text
            style={[styles.locationLabel, { color: colors.textDark }]}
            numberOfLines={2}
          >
            {location || hostelName}
          </Text>
        </View>
      </View>

      <Text style={[styles.locationSource, { color: colors.textMuted }]}>
        {pin ? "Entrance pin set by the landlord" : "Approximate location based on the listing address"}
      </Text>

      <View
        style={[
          styles.mapFrame,
          { height, borderColor: colors.border, backgroundColor: colors.inputBackground },
        ]}
      >
        {renderEmbeddedMap()}
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[
            styles.actionButton,
            { backgroundColor: colors.inputBackground, borderColor: colors.border },
          ]}
          onPress={() => openExternalMap(getGoogleMapsSearchUrl(query))}
          activeOpacity={0.8}
        >
          <Ionicons name="map-outline" size={16} color={colors.textDark} />
          <Text style={[styles.actionText, { color: colors.textDark }]}>
            Open in Maps
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}
          onPress={() => openExternalMap(getGoogleMapsDirectionsUrl(query))}
          activeOpacity={0.8}
        >
          <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
          <Text style={[styles.actionText, { color: "#FFFFFF" }]}>
            Directions
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  locationMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  locationLabel: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  locationSource: { fontSize: 12 },
  mapFrame: {
    width: "100%",
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionText: {
    fontSize: 13,
    fontWeight: "600",
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "600",
  },
  emptySubtext: {
    fontSize: 12,
    textAlign: "center",
  },
});
