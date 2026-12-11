/*
Overview:
- Tenant onboarding step 3.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles student verification (institution, program, student ID); routed via Expo Router.
*/

// app//Onboarding (Registration)/Tenant_Registration/Tenantonboarding3.jsx
import React, { useMemo, useState } from "react";
import { ScrollView, View, Text, TouchableOpacity, StyleSheet, Image, KeyboardAvoidingView, Platform, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import * as ImagePicker from "expo-image-picker";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";

export default function TenantOnboarding3() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [institution, setInstitution] = useState(params.institution || "");
  const [program, setProgram] = useState(params.program || "");
  const [studentIdImage, setStudentIdImage] = useState(params.studentid ?? params.studentIdImage ?? null);

  const styles = useMemo(() => createStyles(colors), [colors]);

  const pickStudentId = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.5,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setStudentIdImage(result.assets[0].uri);
    }
  };

  const takeStudentId = async () => {
    let result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.5,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setStudentIdImage(result.assets[0].uri);
    }
  };

  const handleInstitutionChange = (text) => {
    // Allow letters and spaces only
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setInstitution(filtered);
  };

  const handleProgramChange = (text) => {
    // Allow letters and spaces only
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setProgram(filtered);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={3} total={5} />
          <Text style={styles.header}>Student Details (Optional)</Text>
          <Text style={styles.sub}>Add your school details if you’re a student, or continue without them.</Text>

          <Text style={styles.fieldLabel}>Name of Institution</Text>
          <TextInput style={styles.input} placeholder="e.g. The University of Zambia" placeholderTextColor={colors.placeholder} value={institution} onChangeText={handleInstitutionChange} />

          <Text style={styles.fieldLabel}>Program of Study</Text>
          <TextInput style={styles.input} placeholder="e.g. Bsc. in Computer Science" placeholderTextColor={colors.placeholder} value={program} onChangeText={handleProgramChange} />

          <Text style={styles.fieldLabel}>Upload Student ID</Text>
          <View style={[styles.uploadBox, { borderColor: colors.border }]}>
            <TouchableOpacity style={styles.cloudBtn} onPress={pickStudentId}>
              <Image source={require("../../../assets/cloud-upload.png")} style={styles.cloudIcon} resizeMode="contain" />
              <Text style={[styles.uploadText, { color: colors.textMuted }]}>Tap to Upload Photo</Text>
            </TouchableOpacity>
            <Text style={{ color: colors.textMuted, marginVertical: 6 }}>or</Text>
            <TouchableOpacity style={[styles.takeBtn, { backgroundColor: colors.primary }]} onPress={takeStudentId}>
              <Text style={styles.takeBtnText}>Take Picture</Text>
            </TouchableOpacity>
            {studentIdImage && (
              <View style={styles.imageContainer}>
                <Image source={{ uri: studentIdImage }} style={styles.idPreview} />
                <TouchableOpacity 
                  style={styles.cancelButton}
                  onPress={() => setStudentIdImage(null)}
                >
                  <MaterialIcons name="close" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={[styles.next, { backgroundColor: colors.primary }]}
            onPress={() => {
              updateDraft({
                institution: institution.trim(),
                program: program.trim(),
                studentid: studentIdImage || "",
              });
              // If coming from review, go back to review; otherwise continue to next step
              if (params.fromReview === "true") {
                router.replace({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding5" });
              } else {
                router.push({ pathname: "/Onboarding (Registration)/Tenant_Registration/Tenantonboarding4" });
              }
            }}
          >
            <Text style={styles.nextText}>{params.fromReview === "true"
                ? "Save & Return to Review"
                : institution.trim() || program.trim() || studentIdImage
                  ? "Next"
                  : "Skip for now"}</Text>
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
    uploadBox: { backgroundColor: colors.card, borderRadius: 8, padding: 18, alignItems: "center", marginBottom: 18, borderWidth: 1 },
    cloudBtn: { alignItems: "center", marginBottom: 4 },
    cloudIcon: { width: 36, height: 36, marginBottom: 6, tintColor: colors.textMuted },
    uploadText: { fontSize: 13, marginBottom: 2 },
    takeBtn: { borderRadius: 6, paddingVertical: 8, paddingHorizontal: 24, marginTop: 2 },
    takeBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
    imageContainer: { position: "relative", alignItems: "center", justifyContent: "center", marginTop: 16 },
    idPreview: { width: 100, height: 75, borderRadius: 8, borderWidth: 2, borderColor: colors.primary },
    cancelButton: { position: "absolute", top: -8, right: -8, backgroundColor: "#265a96ff", borderRadius: 20, width: 32, height: 32, justifyContent: "center", alignItems: "center" },
    next: { paddingVertical: 14, borderRadius: 8, alignItems: "center", marginTop: 18 },
    nextText: { color: "#fff", fontWeight: "700" },
  });
}
