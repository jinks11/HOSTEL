import React from "react";
import { View, Text, TouchableOpacity, StyleSheet, Platform, useWindowDimensions } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";

export default function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();

  // Desktop web displays the persistent sidebar instead of bottom tabs
  if (Platform.OS === "web" && width > 768) {
    return null;
  }

  const tabs = [
    { name: "Search", path: "/Search", icon: "search" },
    { name: "Saved", path: "/Saved", icon: "bookmark-outline" },
    { name: "Home", path: "/Home", icon: "home-outline" },
    { name: "Applications", path: "/Applications", icon: "document-text-outline" },
    { name: "Profile", path: "/Profile", icon: "person-outline" },
  ];

  // Function to check if a tab is active
  const isActive = (tabPath) => {
    // Handle different possible path formats
    const normalizedPathname = pathname.replace(/\/$/, ''); // Remove trailing slash
    const normalizedTabPath = tabPath.replace(/\/$/, ''); // Remove trailing slash
    
    return normalizedPathname === normalizedTabPath || 
           normalizedPathname === normalizedTabPath + "/" ||
           (tabPath === "/Search" && (normalizedPathname === "" || normalizedPathname === "/"));
  };

  return (
    <View style={[styles.navbar, { paddingBottom: insets.bottom + 8, backgroundColor: colors.background, borderColor: colors.border }]}>
      {tabs.map((tab) => (
        <TouchableOpacity
          key={tab.name}
          onPress={() => router.push(`/(tenant)${tab.path}`)}
          style={styles.tab}
        >
          <Ionicons
            name={tab.icon}
            size={24}
            color={isActive(tab.path) ? colors.primary : colors.textMuted}
            style={styles.icon}
          />
          <Text
            style={[
              styles.tabText,
              { color: isActive(tab.path) ? colors.primary : colors.textMuted },
              isActive(tab.path) && styles.activeText,
            ]}
          >
            {tab.name}
          </Text>
          {isActive(tab.path) && <View style={[styles.activeIndicator, { backgroundColor: colors.primary }]} />}
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  navbar: {
    flexDirection: "row",
    justifyContent: "space-around",
    borderTopWidth: 1,
    paddingVertical: 8,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  tab: { 
    alignItems: "center",
    flex: 1,
    paddingVertical: 4,
  },
  icon: {
    marginBottom: 2,
  },
  tabText: { 
    fontSize: 12, 
    fontWeight: "400",
  },
  activeText: { 
    fontWeight: "500",
  },
  activeIndicator: {
    position: "absolute",
    bottom: -8,
    left: "50%",
    marginLeft: -15,
    width: 30,
    height: 2,
    borderRadius: 1,
  },
});
