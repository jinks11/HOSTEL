/*
Overview:
- Landlord onboarding step 4.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Captures remaining details or document uploads; routed via Expo Router.
*/

// app//Onboarding (Registration)/Landlord_Registration/LandlordOnboarding4.jsx
import React, { useMemo, useState } from "react";
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Alert } from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { useTheme } from "../../../contexts/ThemeContext";
import { MaterialIcons } from "@expo/vector-icons";
import { registerLandlord, setAuthTokens, loginRequest } from "../../../services/api";

export default function LandlordOnboarding4() {
  const router = useRouter();
  const { params, resetDraft } = useRegistrationDraft();
  const { colors } = useTheme();
  const [submitting, setSubmitting] = useState(false);

  const styles = useMemo(() => createStyles(colors), [colors]);

  // Helper function to mask sensitive information
  const maskAccountNumber = (accountNumber) => {
    if (!accountNumber) return "";
    const digits = accountNumber.replace(/\s/g, "");
    if (digits.length <= 4) return accountNumber;
    return "••••" + accountNumber.slice(-4);
  };

  const maskPhoneNumber = (phone) => {
    if (!phone || phone.length < 4) return phone;
    return "+260 ••• " + phone.slice(-4);
  };

  const handleConfirm = async () => {
    if (!params.email || !params.password) {
      router.replace("/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding1");
      return;
    }
    try {
      setSubmitting(true);

      // Build payload matching Django serializer
      const payload = {
        // Personal Information
        name: params.name || "",
        email: params.email || "",
        phone: params.phone || "",
        gender: params.gender || "",
        role: "SuperAdmin",
        
        // Identification
        id_type: params.idType || "",
        nrc_number: params.idType === "nrc" ? params.nrc : "",
        passport_number: params.idType === "passport" ? params.passport : "",
        
        // Payment Information
        payment_type: params.paymentType || "",
        bank_name: params.bankName || "",
        account_holder_name: params.accountHolderName || "",
        bank_account_number: params.bankAccountNumber ? params.bankAccountNumber.replace(/\s/g, "") : "",
        mobile_network: params.mobileNetwork || "",
        mobile_money_number: params.mobileMoneyNumber || "",
        account_name: params.mobileAccountName || "",
        
        // Security
        password: params.password || "",
        password2: params.password2 || "",
        signature_accepted: params.signatureAccepted === "true",
        accepted_terms: params.acceptedTerms === "true",
      };


      // Call registerLandlord with profile picture and signature
      const resp = await registerLandlord(
        payload,
        params.profile_picture || null,
        params.signature || null
      );


      // If backend returns tokens, store them
      if (resp?.data?.access && resp?.data?.refresh) {
        await setAuthTokens({ access: resp.data.access, refresh: resp.data.refresh });
      } else if (params.email && params.password) {
        // Use email for login instead of username
        await loginRequest(params.email, params.password);
      }

      // Navigate to congratulations screen
      resetDraft({ name: params.name });
      router.replace("/Onboarding (Registration)/Landlord_Registration/LandlordOnboardingFinalPage");
    } catch (err) {
      
      let errorMessage = "Registration failed. Please check your information.";
      if (err.response?.data) {
        if (typeof err.response.data === 'object') {
          errorMessage = Object.entries(err.response.data)
            .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
            .join('\n');
        } else {
          errorMessage = err.response.data;
        }
      } else if (err.message) {
        errorMessage = err.message;
      }
      
      Alert.alert("Registration Failed", errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.page}>
      <HeaderBack onPress={() => router.back()} />
      <View style={styles.container}>
        <ProgressBar step={4} total={4} />
        <Text style={styles.header}>Review Your Details</Text>
        <Text style={styles.sub}>
          Please confirm that all your information is correct before submitting your application.
        </Text>

        {/* Profile Picture */}
        {params.profile_picture ? (
          <View style={{ alignItems: "center", marginBottom: 16 }}>
            <Image source={{ uri: params.profile_picture }} style={[styles.profileImage, { borderColor: colors.primary }]} />
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>Profile Picture</Text>
          </View>
        ) : null}

        {/* Step 1: Personal Information */}
        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Personal Information</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding1", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Full Name: <Text style={{ color: colors.textDark }}>{params.name || ""}</Text></Text>
          
          {params.idType === "nrc" ? (
            <Text style={[styles.infoLine, { color: colors.textMuted }]}>NRC Number: <Text style={{ color: colors.textDark }}>{params.nrc || ""}</Text></Text>
          ) : (
            <Text style={[styles.infoLine, { color: colors.textMuted }]}>Passport Number: <Text style={{ color: colors.textDark }}>{params.passport || ""}</Text></Text>
          )}
          
          {params.gender && (
            <Text style={[styles.infoLine, { color: colors.textMuted }]}>
              Gender: <Text style={{ color: colors.textDark }}>{params.gender.charAt(0).toUpperCase() + params.gender.slice(1)}</Text>
            </Text>
          )}
          
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Phone: <Text style={{ color: colors.textDark }}>{params.phone || ""}</Text></Text>
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Email: <Text style={{ color: colors.textDark }}>{params.email || ""}</Text></Text>
        </View>

        {/* Step 2: Payment Information */}
        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Payment Information</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding2", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          
          {/* Show Bank Account if filled */}
          {params.bankName && params.accountHolderName && params.bankAccountNumber ? (
            <>
              <Text style={[styles.infoLine, { color: colors.textMuted, fontWeight: "600", marginTop: 4 }]}>
                Bank Account
              </Text>
              <Text style={[styles.infoLine, { color: colors.textMuted }]}>Bank Name: <Text style={{ color: colors.textDark }}>{params.bankName}</Text></Text>
              <Text style={[styles.infoLine, { color: colors.textMuted }]}>Account Holder: <Text style={{ color: colors.textDark }}>{params.accountHolderName}</Text></Text>
              <Text style={[styles.infoLine, { color: colors.textMuted }]}>Account Number: <Text style={{ color: colors.textDark }}>{maskAccountNumber(params.bankAccountNumber)}</Text></Text>
            </>
          ) : null}
          
          {/* Show Mobile Money if filled */}
          {params.mobileNetwork && params.mobileMoneyNumber ? (
            <>
              <Text style={[styles.infoLine, { color: colors.textMuted, fontWeight: "600", marginTop: params.bankName ? 8 : 4 }]}>
                Mobile Money
              </Text>
              <Text style={[styles.infoLine, { color: colors.textMuted }]}>Mobile Network: <Text style={{ color: colors.textDark }}>{params.mobileNetwork}</Text></Text>
              <Text style={[styles.infoLine, { color: colors.textMuted }]}>Mobile Money Number: <Text style={{ color: colors.textDark }}>{maskPhoneNumber(params.mobileMoneyNumber)}</Text></Text>
              {params.mobileAccountName && (
                <Text style={[styles.infoLine, { color: colors.textMuted }]}>Account Name: <Text style={{ color: colors.textDark }}>{params.mobileAccountName}</Text></Text>
              )}
            </>
          ) : null}
          
          {/* Show message if no payment info */}
          {!params.bankName && !params.mobileNetwork ? (
            <Text style={[styles.infoLine, { color: colors.textMuted, fontStyle: "italic" }]}>
              No payment information provided
            </Text>
          ) : null}
        </View>

        {/* Step 3: Account Security */}
        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Account Security</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding3", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          
          {/* Digital Signature */}
          {params.signature && (
            <View style={styles.signatureSection}>
              <Text style={[styles.infoLine, { color: colors.textMuted, marginBottom: 4 }]}>Digital Signature:</Text>
              <Image source={{ uri: params.signature }} style={[styles.signaturePreview, { borderColor: colors.border }]} />
            </View>
          )}
          
          {/* Signature Acceptance */}
          <View style={styles.checkboxItem}>
            <MaterialIcons 
              name={params.signatureAccepted === "true" ? "check-circle" : "radio-button-unchecked"} 
              size={16} 
              color={params.signatureAccepted === "true" ? "#10b981" : colors.textMuted} 
            />
            <Text style={[styles.checkboxText, { color: params.signatureAccepted === "true" ? "#10b981" : colors.textMuted }]}>
              Legal signature representation acknowledged
            </Text>
          </View>
          
          {/* Terms Acceptance */}
          <View style={styles.checkboxItem}>
            <MaterialIcons 
              name={params.acceptedTerms === "true" ? "check-circle" : "radio-button-unchecked"} 
              size={16} 
              color={params.acceptedTerms === "true" ? "#10b981" : colors.textMuted} 
            />
            <Text style={[styles.checkboxText, { color: params.acceptedTerms === "true" ? "#10b981" : colors.textMuted }]}>
              Terms and Conditions accepted
            </Text>
          </View>
        </View>


        {/* Confirm Button */}
        <TouchableOpacity
          style={[styles.confirm, { backgroundColor: colors.primary }]}
          onPress={handleConfirm}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.confirmText}>Confirm & Register</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    container: { padding: 20 },
    header: { 
      fontSize: 20, 
      fontWeight: "700", 
      color: colors.textDark, 
      marginTop: 6, 
      marginBottom: 6, 
      textAlign: "center" 
    },
    sub: { 
      color: colors.textMuted, 
      marginBottom: 12, 
      textAlign: "center" 
    },
    confirm: { 
      paddingVertical: 14, 
      borderRadius: 8, 
      alignItems: "center", 
      marginTop: 18, 
      marginBottom: 30 
    },
    confirmText: { 
      color: "#fff", 
      fontWeight: "700" 
    },
    profileImage: { 
      width: 80, 
      height: 80, 
      borderRadius: 40, 
      borderWidth: 2 
    },
    infoSection: { 
      marginBottom: 16, 
      borderRadius: 8, 
      padding: 12 
    },
    infoHeader: { 
      flexDirection: "row", 
      justifyContent: "space-between", 
      alignItems: "center", 
      marginBottom: 8 
    },
    infoTitle: { 
      fontWeight: "700", 
      fontSize: 15 
    },
    infoLine: { 
      fontSize: 14, 
      marginBottom: 6 
    },
    editText: { 
      fontWeight: "600", 
      fontSize: 14 
    },
    
    // Signature
    signatureSection: {
      marginTop: 8,
      marginBottom: 8,
    },
    signaturePreview: {
      width: "100%",
      height: 60,
      resizeMode: "contain",
      borderRadius: 4,
      borderWidth: 1,
    },
    
    // Checkbox
    checkboxItem: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: 8,
    },
    checkboxText: {
      fontSize: 13,
      marginLeft: 6,
      flex: 1,
      lineHeight: 18,
    },
    
    // Notice
    noticeSection: {
      flexDirection: "row",
      alignItems: "flex-start",
      borderRadius: 8,
      padding: 12,
      borderWidth: 1,
      marginBottom: 16,
    },
    noticeText: {
      fontSize: 13,
      marginLeft: 8,
      flex: 1,
      lineHeight: 18,
    },
  });
}