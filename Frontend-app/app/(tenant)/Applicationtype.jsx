/*
Overview:
- Tenant screen to select application type.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Guides tenants through choosing an application flow; routed via Expo Router.
*/

import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../contexts/ThemeContext";
import HeaderBack from "components/HeaderBack";

export default function ApplicationType() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { colors } = useTheme();

  const handleApplyAlone = () => {
    // Navigate to individual application flow with hostel ID
    router.push({ pathname: "/Applicationsubmitted", params: { hostelId: id } });
  };

  const handleApplyGroup = () => {
    // Navigate to group application flow with hostel ID
    router.push({ pathname: "/(tenant)/Groupsearch", params: { hostelId: id } });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
       <HeaderBack onPress={() => router.back()} />

      {/* Title Section */}
      <View style={styles.titleSection}>
        <Text style={[styles.title, { color: colors.textDark }]}>Application Type</Text>
        <Text style={[styles.subtitle, { color: colors.textDark }]}>How would you like to apply?</Text>
      </View>

      {/* Application Options */}
      <View style={styles.optionsContainer}>
        {/* Apply Alone Card */}
        <View style={[styles.optionCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={styles.iconContainer}>
            <Ionicons name="person-outline" size={48} color={colors.textMuted} />
          </View>
          <Text style={[styles.description, { color: colors.textMuted }]}>
            Just for you. submit your personal application.
          </Text>
          <TouchableOpacity 
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={handleApplyAlone}
          >
            <Text style={styles.buttonText}>Apply Alone</Text>
          </TouchableOpacity>
        </View>

        {/* Apply as a Group Card */}
        <View style={[styles.optionCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={styles.iconContainer}>
            <Ionicons name="people-outline" size={48} color={colors.textMuted} />
          </View>
          <Text style={[styles.description, { color: colors.textMuted }]}>
            Apply together with friends at the same hostel.
          </Text>
          <TouchableOpacity 
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={handleApplyGroup}
          >
            <Text style={styles.buttonText}>Apply as a Group</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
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
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  closeButton: {
    padding: 8,
  },
  titleSection: {
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 5,
    marginTop: 50,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    marginBottom: 8,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    textAlign: "center",
  },
  optionsContainer: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: "center",
  },
  optionCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 24,
    marginBottom: 20,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  iconContainer: {
    marginBottom: 16,
  },
  description: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  actionButton: {
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 8,
    width: "100%",
    alignItems: "center",
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
  },
});