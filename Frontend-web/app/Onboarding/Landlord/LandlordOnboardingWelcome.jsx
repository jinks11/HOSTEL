// app/Onboarding/Landlord/LandlordOnboarding1.jsx
import React, { useMemo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";
import { useLandlordDraft } from "../../../contexts/LandlordDraftContext";

export default function LandlordOnboarding1() {
  const router = useRouter();
  const { resetDraft } = useLandlordDraft();
  const { colors } = useTheme();

  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.container}>
      
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="business-outline" size={64} color={colors.primary} />
        </View>
        
        <Text style={[styles.title, { color: colors.textDark }]}>
          Welcome, Landlord!
        </Text>
        
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Create your landlord account to manage hostels, monitor occupancy, track payments, and streamline your student housing operations.
        </Text>

        <View style={styles.benefitsContainer}>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
            <Text style={[styles.benefitText, { color: colors.textDark }]}>
              Manage multiple hostels
            </Text>
          </View>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
            <Text style={[styles.benefitText, { color: colors.textDark }]}>
              Track payments & occupancy
            </Text>
          </View>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
            <Text style={[styles.benefitText, { color: colors.textDark }]}>
              Streamline operations
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.ctaButton, { backgroundColor: colors.primary }]}
          onPress={() => {
            resetDraft();
            router.push("/Onboarding/Landlord/LandlordOnboarding1");
          }}
        >
          <Text style={styles.ctaText}>Let's go!</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 24,
    },
    content: {
      alignItems: "center",
    },
    iconContainer: {
      width: 120,
      height: 120,
      borderRadius: 60,
      backgroundColor: colors.primary + "15",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 24,
    },
    title: {
      fontSize: 28,
      fontWeight: "700",
      textAlign: "center",
      marginBottom: 12,
    },
    subtitle: {
      fontSize: 16,
      textAlign: "center",
      lineHeight: 24,
      marginBottom: 32,
      paddingHorizontal: 8,
    },
    benefitsContainer: {
      width: "100%",
      marginBottom: 32,
    },
    benefitItem: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 16,
      paddingHorizontal: 8,
    },
    benefitText: {
      fontSize: 16,
      marginLeft: 12,
      fontWeight: "500",
    },
    ctaButton: {
      width: "100%",
      paddingVertical: 16,
      borderRadius: 8,
      alignItems: "center",
      marginTop: 8,
    },
    ctaText: {
      color: "#fff",
      fontSize: 16,
      fontWeight: "700",
    },
  });
}

