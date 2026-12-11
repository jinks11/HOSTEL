/*
Overview:
- Tenant onboarding step 2.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Gathers contact and emergency details with validation; routed via Expo Router.
*/

// app//Onboarding (Registration)/Tenant_Registration/Tenantonboarding2.jsx
import React, { useMemo, useState } from "react";
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { useTheme } from "../../../contexts/ThemeContext";

export default function TenantOnboarding2() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [email, setEmail] = useState(params.email || "");
  const [phone, setPhone] = useState(params.phone || "");
  const [residence, setResidence] = useState(params.address || params.residence || "");
  const [emergencyName, setEmergencyName] = useState(params.emergencyName || "");
  const [emergencyPhone, setEmergencyPhone] = useState(params.emergencyCont || params.emergencyPhone || "");

  const handlePhoneChange = (text) => {
    // allow digits only and limit to 10
    const digits = text.replace(/\D/g, "").slice(0, 10);
    setPhone(digits);
  };

  const handleEmergencyPhoneChange = (text) => {
    const digits = text.replace(/\D/g, "").slice(0, 10);
    setEmergencyPhone(digits);
  };

  const handleEmergencyNameChange = (text) => {
    // allow letters and spaces only
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setEmergencyName(filtered);
  };

  const isFormValid = () => {
    const emailValid = email && /^\S+@\S+\.\S+$/.test(email.trim());
    const phoneValid = phone && /^\d{10}$/.test(phone);
    const emergencyPhoneValid = emergencyPhone && /^\d{10}$/.test(emergencyPhone);
    const emergencyNameValid = emergencyName && /^[A-Za-z\s]+$/.test(emergencyName.trim());
    return emailValid && phoneValid && emergencyPhoneValid && emergencyNameValid;
  };

  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={2} total={5} />
          <Text style={styles.header}>Contact Details</Text>
          <Text style={styles.sub}>We'll use this info to keep you updated and to reach your emergency contact if needed.</Text>

          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput style={styles.input} placeholder="Email" placeholderTextColor={colors.placeholder} value={email} onChangeText={setEmail} keyboardType="email-address" />

          <Text style={styles.fieldLabel}>Phone Number</Text>
          <TextInput style={[styles.input, (phone && phone.length !== 10) && { borderColor: "#ef4444" }]} placeholder="Phone Number" placeholderTextColor={colors.placeholder} value={phone} onChangeText={handlePhoneChange} keyboardType="phone-pad" maxLength={10} />
          {phone && phone.length !== 10 ? <Text style={styles.errorText}>Phone number must be 10 digits.</Text> : null}

          <Text style={styles.fieldLabel}>Residential Address</Text>
          <TextInput style={styles.input} placeholder="e.g. Plot 123, Lake Road" placeholderTextColor={colors.placeholder} value={residence} onChangeText={setResidence} />

          <Text style={styles.fieldLabel}>Name of Emergency Contact</Text>
          <TextInput style={[styles.input, (emergencyName && emergencyName.trim() === "") && { borderColor: "#ef4444" }]} placeholder="Name of Emergency Contact" placeholderTextColor={colors.placeholder} value={emergencyName} onChangeText={handleEmergencyNameChange} />
          {emergencyName && emergencyName.trim() === "" ? <Text style={styles.errorText}>Please enter a valid name.</Text> : null}

          <Text style={styles.fieldLabel}>Phone Number of Emergency Contact</Text>
          <TextInput style={[styles.input, (emergencyPhone && emergencyPhone.length !== 10) && { borderColor: "#ef4444" }]} placeholder="Phone Number of Emergency Contact" placeholderTextColor={colors.placeholder} value={emergencyPhone} onChangeText={handleEmergencyPhoneChange} keyboardType="phone-pad" maxLength={10} />
          {emergencyPhone && emergencyPhone.length !== 10 ? <Text style={styles.errorText}>Emergency phone must be 10 digits.</Text> : null}

          <TouchableOpacity
            style={[
              styles.next,
              { backgroundColor: isFormValid() ? colors.primary : colors.border, opacity: isFormValid() ? 1 : 0.6 },
            ]}
            onPress={() => {
              if (!isFormValid()) return;
              updateDraft({
                email,
                phone,
                address: residence,
                emergencyName,
                emergencyCont: emergencyPhone,
              });
              // If coming from review, go back to review; otherwise continue to next step
              if (params.fromReview === "true") {
                router.replace({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding5" });
              } else {
                router.push({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding3" });
              }
            }}
            disabled={!isFormValid()}
          >
            <Text style={styles.nextText}>{params.fromReview === "true" ? "Save & Return to Review" : "Next"}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    container: { padding: 20 },
    header: { fontSize: 20, fontWeight: "700", color: colors.textDark, marginTop: 6, marginBottom: 6, textAlign: "center" },
    sub: { color: colors.textMuted, marginBottom: 12, textAlign: "center" },
    fieldLabel: { fontSize: 14, fontWeight: "600", color: colors.textDark, marginBottom: 4, marginLeft: 2, marginTop: 10 },
    input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: 12, fontSize: 14, backgroundColor: colors.inputBackground, color: colors.textDark, marginBottom: 12 },
    next: { paddingVertical: 14, borderRadius: 8, alignItems: "center", marginTop: 18 },
    nextText: { color: "#fff", fontWeight: "700" },
    errorText: { color: "red", fontSize: 12, marginLeft: 4, marginTop: -4, marginBottom: 6 },
  });
}
