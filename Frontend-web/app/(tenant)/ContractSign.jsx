import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Image, Platform, TextInput } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getContract, fillContract, finalizeContract as submitContract } from "../../lib/api";
import { showAlert } from "../../lib/dialogs";
import BottomNav from "../../components/BottomNav";

export default function ContractSign() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { contractId } = useLocalSearchParams();
  
  const [loading, setLoading] = useState(true);
  const [contract, setContract] = useState(null);
  const [step, setStep] = useState(1); // 1: Review, 2: Fill, 3: Sign
  const [formData, setFormData] = useState({
    applicant_name: "",
    start_date: "",
    end_date: "",
  });
  const [signature, setSignature] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchOrCreateContract();
  }, []);

  const fetchOrCreateContract = async () => {
    try {
      const { data } = await getContract(contractId);
      if (data.immutable) {
        router.replace({ pathname: "/(tenant)/Payment", params: { contractId } });
        return;
      }
      setContract(data);
      setFormData({
        applicant_name: data.applicant_name || "",
        start_date: data.start_date || "",
        end_date: data.end_date || "",
      });
    } catch (failure) {
      showAlert("Error", getApiError(failure, "Failed to load contract."));
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (field, value) => {
    setFormData((previous) => ({ ...previous, [field]: value }));
  };

  const saveFormData = async () => {
    if (!formData.applicant_name || !formData.start_date || !formData.end_date) {
      showAlert("Validation", "Enter your name, start date, and end date.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await fillContract(contract.id, formData);
      setContract(data.contract);
      if (data.contract.template_revision !== contract.template_revision) {
        setSignature(null);
        setStep(1);
        showAlert("Contract updated", "Review the updated terms before signing.");
      } else {
        setStep(3);
      }
    } catch (failure) {
      showAlert("Error", getApiError(failure, "Failed to save contract details."));
    } finally {
      setSubmitting(false);
    }
  };

  const pickSignatureImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mimeType = asset.file?.type || asset.mimeType;
      if (!["image/jpeg", "image/png"].includes(mimeType)) {
        showAlert("Unsupported image", "Choose a JPEG or PNG file.");
        return;
      }
      if ((asset.file?.size || asset.fileSize) > 5 * 1024 * 1024) {
        showAlert("Image is too large", "Choose an image under 5 MB.");
        return;
      }
      setSignature(asset);
    } catch {
      showAlert("Error", "Failed to open the image picker.");
    }
  };

  const finalizeContract = async () => {
    if (!signature) return;
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("template_revision", contract.template_revision);
      const name = signature.fileName || (signature.mimeType === "image/png" ? "signature.png" : "signature.jpg");
      if (Platform.OS === "web") {
        const file = signature.file || await (await fetch(signature.uri)).blob();
        formData.append("signature_image", file, name);
      } else {
        formData.append("signature_image", { uri: signature.uri, type: signature.mimeType, name });
      }
      await submitContract(contract.id, formData);
      router.replace({ pathname: "/(tenant)/Payment", params: { contractId: contract.id } });
    } catch (failure) {
      if (failure.response?.status === 409) {
        setSignature(null);
        setStep(1);
        await fetchOrCreateContract();
      }
      showAlert("Error", getApiError(failure, "Failed to finalize the contract."));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.centerContent, { paddingTop: insets.top }]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (!contract) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.centerContent, { paddingTop: insets.top }]}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={[styles.errorText, { color: colors.textDark }]}>Failed to load contract</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top }]}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={colors.textDark} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textDark }]}>Contract Signing</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Step Indicator */}
        <View style={styles.stepIndicator}>
          {[1, 2, 3].map((stepNum) => (
            <View key={stepNum} style={styles.stepContainer}>
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor: step >= stepNum ? colors.primary : colors.inputBackground,
                  },
                ]}
              >
                {step > stepNum ? (
                  <Ionicons name="checkmark" size={16} color="#fff" />
                ) : (
                  <Text style={{ color: step >= stepNum ? "#fff" : colors.textMuted }}>{stepNum}</Text>
                )}
              </View>
              <Text
                style={[
                  styles.stepLabel,
                  { color: step >= stepNum ? colors.primary : colors.textMuted },
                ]}
              >
                {stepNum === 1 ? "Review" : stepNum === 2 ? "Fill Details" : "Sign"}
              </Text>
            </View>
          ))}
        </View>

        {/* Step 1: Review Contract */}
        {step === 1 && (
          <View style={styles.stepContent}>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Contract Details</Text>
              <Text style={[styles.sectionText, { color: colors.textMuted }]}>
                Please review the contract terms before proceeding.
              </Text>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Hostel Block</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.block?.name || "Unknown"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Template</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.template_title || "Standard Contract"}
                </Text>
              </View>

              {[
                ["Terms and conditions", contract.application?.block?.hostel_terms],
                ["Hostel rules", contract.application?.block?.rules],
              ].map(([label, value]) => value ? (
                <View key={label} style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>{label}</Text>
                  <Text style={[styles.infoValue, { color: colors.textDark }]}>{value}</Text>
                </View>
              ) : null)}

              <TouchableOpacity
                style={[styles.proceedButton, { backgroundColor: colors.primary }]}
                onPress={() => setStep(2)}
              >
                <Text style={styles.proceedButtonText}>Review Completed, Next</Text>
                <Ionicons name="arrow-forward" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Step 2: Fill Details */}
        {step === 2 && (
          <View style={styles.stepContent}>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Accommodation Details</Text>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: colors.textDark }]}>Your Full Name *</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.inputBackground,
                      color: colors.textDark,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="Enter your full name"
                  placeholderTextColor={colors.textMuted}
                  value={formData.applicant_name}
                  onChangeText={(text) => handleInputChange("applicant_name", text)}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: colors.textDark }]}>Start Date *</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.inputBackground,
                      color: colors.textDark,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  value={formData.start_date}
                  onChangeText={(text) => handleInputChange("start_date", text)}
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: colors.textDark }]}>End Date *</Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.inputBackground,
                      color: colors.textDark,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  value={formData.end_date}
                  onChangeText={(text) => handleInputChange("end_date", text)}
                />
              </View>

              <TouchableOpacity
                style={[styles.proceedButton, { backgroundColor: colors.primary }]}
                onPress={saveFormData}
                disabled={submitting}
              >
                <Text style={styles.proceedButtonText}>Save & Continue to Sign</Text>
                <Ionicons name="arrow-forward" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Step 3: Sign Contract */}
        {step === 3 && (
          <View style={styles.stepContent}>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Sign Contract</Text>

              <View style={[styles.signatureBox, { borderColor: colors.border }]}>
                {signature ? (
                  <View style={styles.signatureDisplay}>
                    <Image source={{ uri: signature.uri }} style={styles.signatureImage} resizeMode="contain" />
                  </View>
                ) : (
                  <Text style={[styles.signaturePlaceholder, { color: colors.textMuted }]}>
                    Your signature will appear here
                  </Text>
                )}
              </View>

              <TouchableOpacity
                style={[styles.signButton, { borderColor: colors.primary }]}
                onPress={pickSignatureImage}
              >
                <Ionicons name="pencil-outline" size={16} color={colors.primary} />
                <Text style={[styles.signButtonText, { color: colors.primary }]}>Upload Signature</Text>
              </TouchableOpacity>

              <Text style={[styles.agreementText, { color: colors.textMuted }]}>
                By signing, you agree to all terms and conditions outlined in this contract. You will be required to
                make payment after signing.
              </Text>

              <TouchableOpacity
                style={[styles.finalizeButton, { backgroundColor: colors.primary }]}
                onPress={finalizeContract}
                disabled={!signature || submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done" size={16} color="#fff" />
                    <Text style={styles.finalizeButtonText}>Finalize & Submit</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 120,
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  errorText: {
    fontSize: 16,
    marginTop: 12,
  },
  stepIndicator: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    marginBottom: 24,
  },
  stepContainer: {
    alignItems: "center",
  },
  stepCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  stepLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  stepContent: {
    marginBottom: 24,
  },
  card: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 8,
  },
  sectionText: {
    fontSize: 14,
    marginBottom: 16,
  },
  infoGroup: {
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  infoLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: "600",
  },
  formGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  signatureBox: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderRadius: 8,
    padding: 32,
    marginVertical: 16,
    minHeight: 120,
    justifyContent: "center",
    alignItems: "center",
  },
  signatureDisplay: {
    alignItems: "center",
  },
  signatureImage: {
    width: 200,
    height: 100,
  },
  signaturePlaceholder: {
    fontSize: 14,
  },
  signButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    marginBottom: 16,
    gap: 8,
  },
  signButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  agreementText: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 16,
    textAlign: "center",
  },
  proceedButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 16,
    gap: 8,
  },
  proceedButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  signButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    marginBottom: 16,
    gap: 8,
  },
  finalizeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  finalizeButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
});
