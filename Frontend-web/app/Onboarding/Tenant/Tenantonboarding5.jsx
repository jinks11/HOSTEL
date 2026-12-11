// app/Onboarding5.jsx
import React, { useMemo, useState } from "react";
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, Image, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { useTheme } from "../../../contexts/ThemeContext";
import { useAuth } from "../../../contexts/AuthContext";
import { showAlert } from "../../../lib/dialogs";
import { getApiError, registerTenant, setAuthTokens, loginRequest } from "../../../lib/api";

export default function Tenantonboarding5() {
  const router = useRouter();
  const { params, resetDraft } = useRegistrationDraft();
  const { colors } = useTheme();
  const { refreshProfile } = useAuth();
  const [submitting, setSubmitting] = useState(false);

  const styles = useMemo(() => createStyles(colors), [colors]);

  const convertToDjangoDate = (dateStr) => {
    if (!dateStr) return "";
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
    }
    return dateStr;
  };

  const handleConfirm = async () => {
    if (!params.email || !params.password) {
      router.replace("/Onboarding/Tenant/Tenantonboarding1");
      return;
    }
    try {
      setSubmitting(true);

      // Build payload matching Django serializer EXACTLY
      const payload = {
        name: params.name || "",
        username: params.username || "",
        gender: params.gender || "",
        dob: convertToDjangoDate(params.dob) || "", // Convert to YYYY-MM-DD
        role: "student", // MUST be 'student'
        email: params.email || "",
        phone: params.phone || "",
        emergencyName: params.emergencyName || "",
        emergencyCont: params.emergencyCont || params.emergencyPhone || "", // lowercase
        address: params.address || params.residence || "",
        university: params.institution || "", // field name MUST be 'university'
        study_program: params.program || "", // Change from 'program' to 'study_program'
        password: params.password || "",
        password2: params.password2 || "",
      };

      // Add identification number based on idType
      if (params.idType === "nrc" && params.nrc) {
        payload.nrc_number = params.nrc;
      } else if (params.idType === "passport" && params.passport) {
        // If your model has passport field, uncomment:
        // payload.passport_number = params.passport;
      }

      const { data } = await registerTenant(payload, params.profile_picture || null, params.studentid || null);

      try {
        if (data?.access && data?.refresh) {
          await setAuthTokens({ access: data.access, refresh: data.refresh });
        } else {
          await loginRequest(params.email, params.password);
        }
        await refreshProfile();
        resetDraft({ name: params.name });
        router.replace("/Onboarding/Tenant/Tenantonboardingcongrats");
      } catch {
        resetDraft();
        showAlert("Account created", "Log in with the email and password you just registered.", () => router.replace("/Login"));
      }
    } catch (failure) {
      showAlert("Registration failed", getApiError(failure, "Please check your information and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.page}>
      <HeaderBack onPress={() => router.back()} />
      <View style={styles.container}>
        <ProgressBar step={5} total={5} />
        <Text style={styles.header}>Review Your Details</Text>
        <Text style={styles.sub}>
          Please confirm that your information is correct. These details will be used in your hostel application.
        </Text>

        
        {params.profile_picture ? (
          <View style={{ alignItems: "center", marginBottom: 16 }}>
            <Image source={{ uri: params.profile_picture }} style={[styles.profileImage, { borderColor: colors.primary }]} />
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>Profile Picture</Text>
          </View>
        ) : null}

        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Personal Details</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding/Tenant/Tenantonboarding1", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Full Name: {params.name || ""}</Text>
          {params.idType === "nrc" ? (
            <Text style={[styles.infoLine, { color: colors.textMuted }]}>NRC Number: {params.nrc || ""}</Text>
          ) : (
            <Text style={[styles.infoLine, { color: colors.textMuted }]}>Passport Number: {params.passport || ""}</Text>
          )}
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Date of Birth: {params.dob || ""}</Text>
          {params.gender && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Gender: {params.gender.charAt(0).toUpperCase() + params.gender.slice(1)}</Text>}
        </View>

        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Contact Details</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding/Tenant/Tenantonboarding2", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Email: {params.email || ""}</Text>
          <Text style={[styles.infoLine, { color: colors.textMuted }]}>Phone Number: {params.phone || ""}</Text>
          {(params.address || params.residence) && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Residential Address: {params.address || params.residence}</Text>}
          {params.emergencyName && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Emergency Contact Name: {params.emergencyName}</Text>}
          {(params.emergencyCont || params.emergencyPhone) && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Emergency Contact Phone: {params.emergencyCont || params.emergencyPhone}</Text>}
        </View>

        <View style={[styles.infoSection, { backgroundColor: colors.card }]}>
          <View style={styles.infoHeader}>
            <Text style={[styles.infoTitle, { color: colors.textDark }]}>Student Details</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: "/Onboarding/Tenant/Tenantonboarding3", params: { fromReview: "true" } })}>
              <Text style={[styles.editText, { color: colors.primary }]}>Edit</Text>
            </TouchableOpacity>
          </View>
          {!!params.institution && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Institution: {params.institution}</Text>}
          {!!params.program && <Text style={[styles.infoLine, { color: colors.textMuted }]}>Program of Study: {params.program}</Text>}
        </View>

        
        {params.studentid ? (
          <View style={{ alignItems: "center", marginTop: 16 }}>
            <Image source={{ uri: params.studentid }} style={[styles.studentIdImage, { borderColor: colors.primary }]} />
            <Text style={{ color: colors.textMuted, marginTop: 4 }}>Student ID</Text>
          </View>
        ) : null}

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
    header: { fontSize: 20, fontWeight: "700", color: colors.textDark, marginTop: 6, marginBottom: 6, textAlign: "center" },
    sub: { color: colors.textMuted, marginBottom: 12, textAlign: "center" },
    confirm: { paddingVertical: 14, borderRadius: 8, alignItems: "center", marginTop: 18, marginBottom: 30 },
    confirmText: { color: "#fff", fontWeight: "700" },
    profileImage: { width: 80, height: 80, borderRadius: 40, borderWidth: 2 },
    studentIdImage: { width: 120, height: 90, borderRadius: 8, borderWidth: 2 },
    infoSection: { marginBottom: 16, borderRadius: 8, padding: 12 },
    infoHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
    infoTitle: { fontWeight: "700", fontSize: 15 },
    infoLine: { fontSize: 14, marginBottom: 2 },
    editText: { fontWeight: "600", fontSize: 14 },
  });
}