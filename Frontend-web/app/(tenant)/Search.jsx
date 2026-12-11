import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormButton, FormField } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { design } from "../../constants/Colors";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { getHostelBlocks, getNotificationCount } from "../../lib/api";

const filters = [
  ["available", "Available now"], ["all", "All hostels"], ["limited", "Limited"], ["full", "Full"],
];

function filterListings(listings, query, location, filter) {
  const term = query.trim().toLowerCase();
  const area = location.trim().toLowerCase();

  return listings.filter((item) => {
    const itemLocation = item.location.toLowerCase();
    const matchesQuery = !term || item.name.toLowerCase().includes(term) || itemLocation.includes(term);
    const matchesLocation = !area || itemLocation.includes(area);
    const matchesAvailability = filter === "all" || (
      filter === "available" ? item.available > 0 : item.status === filter
    );
    return matchesQuery && matchesLocation && matchesAvailability;
  });
}

function toListing(block) {
  const available = block.available_bedspaces ?? 0;
  return {
    id: block.id, name: block.name || "Unknown hostel", location: block.location || "",
    price: block.min_price == null ? "Price unavailable" : `K ${block.min_price}`,
    beds: block.total_bedspaces ?? 0, available,
    status: available <= 0 ? "full" : available < 5 ? "limited" : "available",
    rating: block.rating, reviews: block.review_count ?? 0,
    image: Array.isArray(block.hostel_images) ? block.hostel_images[0] : null,
  };
}

const PropertyCard = memo(function PropertyCard({ item, width, onOpen }) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const tone = { full: "error", limited: "warning", available: "success" }[item.status];
  const availability = item.status === "full" ? "Full" : item.available + (item.status === "limited" ? " left" : " available");
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={["View " + item.name, item.location, item.price, availability].filter(Boolean).join(", ")}
      onPress={() => onOpen(item.id)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.card, { width, backgroundColor: pressed ? colors.inputBackground : colors.card,
        borderColor: focused ? colors.focus : colors.border }]}
    >
      <View style={[styles.photo, { backgroundColor: colors.inputBackground }]}>
        {item.image ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <Ionicons name="images-outline" size={26} color={colors.textMuted} />}
      </View>
      <View style={styles.cardBody}>
        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: colors.textDark }]}>{item.price}</Text>
          <Text style={[styles.badge, { color: colors[tone], backgroundColor: colors[tone + "Surface"] }]}>{availability}</Text>
        </View>
        <Text numberOfLines={2} style={[styles.propertyName, { color: colors.textDark }]}>{item.name}</Text>
        {!!item.location && <Text numberOfLines={2} style={{ color: colors.textMuted }}>{item.location}</Text>}
        <Text style={{ color: colors.textMuted }}>{item.beds} total bedspaces</Text>
        <View style={styles.priceRow}>
          <Text style={{ color: colors.textMuted }}>{item.reviews ? `★ ${Number(item.rating).toFixed(1)} (${item.reviews})` : "No reviews yet"}</Text>
          <Text style={[styles.link, { color: colors.activeNavText }]}>View hostel</Text>
        </View>
      </View>
    </Pressable>
  );
});

const keyForItem = (item) => String(item.id);
const bell = (color) => <Ionicons name="notifications-outline" size={22} color={color} />;

function Listings() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [filter, setFilter] = useState("available");
  const [focused, setFocused] = useState(false);
  const [width, setWidth] = useState(0);
  const pending = useRef(null);
  const badgeRequest = useRef(null);

  const load = useCallback((quiet = false) => {
    if (pending.current) return pending.current;
    if (!quiet) setRefreshing(true);
    pending.current = getHostelBlocks()
      .then(({ data }) => {
        setListings(data.map(toListing));
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => { pending.current = null; setRefreshing(false); });
    return pending.current;
  }, []);

  const refresh = useCallback(() => {
    if (!badgeRequest.current) {
      badgeRequest.current = getNotificationCount().then(({ data }) => setUnread(data.unread_count || 0))
        .catch(() => {}).finally(() => { badgeRequest.current = null; });
    }
    return load();
  }, [load]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  useAvailabilityRefresh(() => load(true), listings !== null);

  const results = useMemo(
    () => filterListings(listings ?? [], query, location, filter),
    [listings, query, location, filter],
  );

  const columns = Math.min(3, Math.max(1, Math.floor((width + design.space.md) / (280 + design.space.md))));
  const cardWidth = width > 0 ? Math.floor((width - (columns - 1) * design.space.md) / columns) : "100%";
  const open = useCallback((id) => router.push({ pathname: "/(tenant)/Searchview", params: { id } }), [router]);
  const renderItem = useCallback(({ item }) => <PropertyCard item={item} width={cardWidth} onOpen={open} />, [cardWidth, open]);
  const reset = () => {
    setQuery("");
    setLocation("");
    setFilter("available");
  };
  const filtered = Boolean(query.trim() || location.trim() || filter !== "available");

  return (
    <ResponsiveShell userType="tenant">
      <View style={[styles.page, { paddingTop: insets.top + design.space.lg }]}>
        <View style={styles.priceRow}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.textDark }]}>Search</Text>
          <View>
            <FormButton variant="outline" iconOnly icon={bell}
              label={unread ? `Notifications, ${unread} unread` : "Notifications"}
              onPress={() => router.push("/(tenant)/Notifications")} />
            {unread > 0 && <View pointerEvents="none" style={[styles.counter, { backgroundColor: colors.error }]}>
              <Text style={{ color: colors.onError, fontSize: 11 }}>{unread > 9 ? "9+" : unread}</Text>
            </View>}
          </View>
        </View>
        <View style={styles.searchFields}>
          <View style={styles.searchField}>
            <Text style={[styles.fieldLabel, { color: colors.textDark }]}>Search</Text>
            <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: focused ? colors.focus : colors.controlBorder }]}>
              <Ionicons name="search-outline" size={20} color={colors.textMuted} />
              <TextInput accessibilityLabel="Search by hostel name or location" placeholder="Search by name or location"
                value={query} onChangeText={setQuery} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                placeholderTextColor={colors.placeholder} style={[styles.input, { color: colors.textDark }]} />
            </View>
          </View>
          <View style={styles.searchField}>
            <FormField label="Location" placeholder="Town, area, or street"
              value={location} onChangeText={setLocation} />
          </View>
        </View>
        <View style={styles.filters} accessibilityLabel="Filter by availability">
          {filters.map(([value, label]) => <FormButton key={value} label={label} selected={value === filter}
            variant={value === filter ? "primary" : "outline"} onPress={() => setFilter(value)} />)}
        </View>
        {error && <View style={styles.message}>
          <Text accessibilityRole="alert" style={{ color: colors.error }}>{listings ? "Could not refresh listings." : "Could not load hostels."}</Text>
          <FormButton label="Retry" variant="outline" onPress={refresh} />
        </View>}
        {listings === null && !error && <View style={styles.message}>
          <ActivityIndicator color={colors.activeNavText} accessibilityLabel="Loading hostels" />
          <Text style={{ color: colors.textMuted }}>Loading hostels…</Text>
        </View>}
        <View style={styles.listArea} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}>
          {listings !== null && <FlatList key={columns} numColumns={columns} data={results} keyExtractor={keyForItem}
            renderItem={renderItem} columnWrapperStyle={columns > 1 ? styles.columns : undefined}
            keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.activeNavText} />}
            ListEmptyComponent={<View style={styles.message}>
              <Text accessibilityLiveRegion="polite" style={{ color: colors.textDark }}>
                {filtered ? "No hostels match these filters." : "No hostels have bookable bedspaces right now."}
              </Text>
              {filtered && <FormButton label="Clear search and filters" variant="outline" onPress={reset} />}
              {!filtered && listings.length > 0 && (
                <FormButton label="Browse all hostels" variant="outline" onPress={() => setFilter("all")} />
              )}
            </View>}
          />}
        </View>
      </View>
    </ResponsiveShell>
  );
}

export default function Search() {
  const { user, loadingAuth } = useAuth();
  if (loadingAuth) return <ActivityIndicator accessibilityLabel="Loading search" />;
  return <Listings key={user?.id ?? user?.email ?? "guest"} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, minWidth: 0, paddingHorizontal: design.space.lg, gap: design.space.md },
  title: { fontSize: design.type.title, fontWeight: "800" },
  searchFields: { flexDirection: "row", flexWrap: "wrap", gap: design.space.md },
  searchField: { flex: 1, flexBasis: 240, minWidth: 0 },
  fieldLabel: { fontSize: design.type.label, fontWeight: "600", marginBottom: design.space.xs },
  searchBox: { flexDirection: "row", alignItems: "center", gap: design.space.sm, borderWidth: 2,
    borderRadius: design.radius.control, paddingHorizontal: design.space.md },
  input: { flex: 1, minWidth: 0, fontSize: design.type.body, minHeight: design.target },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: design.space.sm },
  listArea: { flex: 1, minWidth: 0 },
  columns: { gap: design.space.md },
  card: { borderWidth: 2, overflow: "hidden", borderRadius: design.radius.card, marginBottom: design.space.md },
  cardBody: { padding: design.space.md, gap: design.space.sm },
  photo: { width: "100%", height: 144, alignItems: "center", justifyContent: "center" },
  priceRow: { flexDirection: "row", flexWrap: "wrap", gap: design.space.sm, alignItems: "center", justifyContent: "space-between" },
  price: { fontSize: 18, fontWeight: "700" },
  propertyName: { fontSize: 17, fontWeight: "700" },
  link: { fontSize: design.type.label, fontWeight: "600" },
  badge: { paddingHorizontal: design.space.sm, paddingVertical: design.space.xs, borderRadius: design.radius.pill,
    fontSize: design.type.small, fontWeight: "600" },
  counter: { position: "absolute", right: -3, top: -4, paddingHorizontal: 5, borderRadius: design.radius.pill },
  message: { padding: design.space.lg, alignItems: "center", gap: design.space.sm },
});
