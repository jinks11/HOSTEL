// components/AdminBottomNav.jsx
import React from "react";
import { View, TouchableOpacity, StyleSheet, Text } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";

export default function AdminBottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const navItems = [
    { name: "Home", icon: "home-outline", route: "/(admin)/AdminHome" },
    { name: "Tenants", icon: "people-outline", route: "/(admin)/Tenants" },
    { name: "Rooms", icon: "bed-outline", route: "/(admin)/Rooms" },
    { name: "Maintenance", icon: "construct-outline", route: "/(admin)/CaretakerMaintenance" },
    { name: "Announcements", icon: "megaphone-outline", route: "/(admin)/Announcements" },
  ];

  const isActive = (tabPath) => {
    const normalizedPathname = (pathname || "").replace(/\/$/, "");
    const normalizedTabPath = (tabPath || "").replace("/(admin)", "").replace(/\/$/, "");
    
    return (
      normalizedPathname === normalizedTabPath ||
      normalizedPathname === normalizedTabPath + "/" ||
      normalizedPathname.includes(normalizedTabPath)
    );
  };

  return (
    <View
      style={[
        styles.navbar,
        {
          paddingBottom: insets.bottom + 8,
          backgroundColor: colors.background,
          borderColor: colors.border,
        },
      ]}
    >
      {navItems.map((item) => (
        <TouchableOpacity
          key={item.name}
          style={styles.navItem}
          onPress={() => router.push(item.route)}
        >
          <Ionicons
            name={item.icon}
            size={24}
            color={isActive(item.route) ? colors.primary : colors.textMuted}
            style={styles.icon}
          />
          <Text
            style={[
              styles.navText,
              {
                color: isActive(item.route) ? colors.primary : colors.textMuted,
              },
              isActive(item.route) && styles.activeText,
            ]}
          >
            {item.name}
          </Text>
          {isActive(item.route) && (
            <View style={[styles.activeIndicator, { backgroundColor: colors.primary }]} />
          )}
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
  navItem: {
    alignItems: "center",
    flex: 1,
    paddingVertical: 4,
  },
  icon: {
    marginBottom: 2,
  },
  navText: {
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