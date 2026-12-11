/*
Overview:
- Tenant onboarding final page (celebratory + next steps).
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Shows animations and CTA to proceed to app experience; routed via Expo Router.
*/

// app//Onboarding (Registration)/Tenant_Registration/TenantonboardingFinalPage.jsx
import React, { useMemo, useEffect, useRef } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Animated, Image } from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import { useTheme } from "../../../contexts/ThemeContext";

export default function TenantonboardingFinalPage() {
  const router = useRouter();
  const { params } = useRegistrationDraft();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Animated values for GIF entrance
  const gifOpacity = useRef(new Animated.Value(0)).current;
  const gifScale = useRef(new Animated.Value(0.5)).current;
  
  // Animated values for text entrance
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleTranslateY = useRef(new Animated.Value(20)).current;
  const subtitleOpacity = useRef(new Animated.Value(0)).current;
  const buttonScale = useRef(new Animated.Value(0.8)).current;
  const buttonOpacity = useRef(new Animated.Value(0)).current;

  // Entrance Animation Sequence
  useEffect(() => {
    Animated.sequence([
      // First: GIF appears with bounce
      Animated.parallel([
        Animated.timing(gifOpacity, { 
          toValue: 1, 
          duration: 600, 
          useNativeDriver: true 
        }),
        Animated.spring(gifScale, { 
          toValue: 1, 
          friction: 4,
          tension: 40,
          useNativeDriver: true 
        }),
      ]),
      // Then: Title fades in and slides up
      Animated.parallel([
        Animated.timing(titleOpacity, { 
          toValue: 1, 
          duration: 500, 
          useNativeDriver: true 
        }),
        Animated.timing(titleTranslateY, { 
          toValue: 0, 
          duration: 500, 
          useNativeDriver: true 
        }),
      ]),
      // Then: Subtitle fades in
      Animated.timing(subtitleOpacity, { 
        toValue: 1, 
        duration: 500, 
        useNativeDriver: true 
      }),
      // Finally: Button pops in
      Animated.parallel([
        Animated.spring(buttonScale, { 
          toValue: 1, 
          friction: 5,
          tension: 50,
          useNativeDriver: true 
        }),
        Animated.timing(buttonOpacity, { 
          toValue: 1, 
          duration: 400, 
          useNativeDriver: true 
        }),
      ]),
    ]).start();
  }, [gifOpacity, gifScale, titleOpacity, titleTranslateY, subtitleOpacity, buttonScale, buttonOpacity]);

  const displayName = params?.name || params?.email || "Tenant";

  return (
    <View style={styles.page}>
      {/* HeaderBack component removed */}
      <View style={styles.centeredContent}>
        
        {/* Celebratory Animated Image */}
        <Animated.View
          style={[
            styles.gifContainer,
            {
              opacity: gifOpacity,
              transform: [{ scale: gifScale }],
            },
          ]}>
          <Image
            source={require("../../../assets/congrats.png")}
            style={styles.gif}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Animated Title */}
        <Animated.Text 
          style={[
            styles.title, 
            { 
              color: colors.textDark,
              opacity: titleOpacity,
              transform: [{ translateY: titleTranslateY }]
            }
          ]}
        >
          Welcome, {displayName}! 🎉
        </Animated.Text>

        {/* Animated Subtitles */}
        <Animated.View style={{ opacity: subtitleOpacity }}>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Your profile is ready.
          </Text>

          <Text style={[styles.subtitle, { color: colors.textMuted, marginTop: 8 }]}>
            Start exploring hostels that match your preferences.
          </Text>
        </Animated.View>

        {/* Animated Button */}
        <Animated.View 
          style={{ 
            width: '100%',
            opacity: buttonOpacity,
            transform: [{ scale: buttonScale }]
          }}
        >
          <TouchableOpacity
            style={[styles.cta, { backgroundColor: colors.primary }]}
            onPress={() => router.replace("/(tenant)/Search")}
          >
            <Text style={styles.ctaText}>Explore Hostels</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centeredContent: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 24,
    },
    gifContainer: {
      marginBottom: 24,
      zIndex: 2,
    },
    gif: {
      width: 180,
      height: 180,
    },
    title: {
      fontSize: 24,
      fontWeight: "700",
      marginTop: 12,
      textAlign: "center",
    },
    subtitle: {
      fontSize: 15,
      textAlign: "center",
      marginTop: 8,
      lineHeight: 22,
    },
    status: {
      marginTop: 10,
      fontSize: 13,
      textAlign: "center",
    },
    cta: {
      marginTop: 28,
      paddingVertical: 14,
      paddingHorizontal: 48,
      borderRadius: 12,
      width: "100%",
      alignItems: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 5,
    },
    ctaText: {
      color: "#fff",
      fontWeight: "700",
      fontSize: 16,
    },
    ctaSecondary: {
      marginTop: 12,
      paddingVertical: 12,
      paddingHorizontal: 48,
      borderRadius: 8,
      width: "100%",
      alignItems: "center",
      borderWidth: 1,
    },
    ctaTextSecondary: {
      fontWeight: "700",
    },
  });
}