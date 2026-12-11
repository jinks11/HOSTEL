/*
Overview:
- Tenant screen for reviewing and signing contracts.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Presents contract content and signature flow; routed via Expo Router.
*/

import React, { useState, useRef, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Image, TextInput } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { getAuthToken, API_BASE, loadPrivateImage } from "../../services/api";
import BottomNav from "../../components/BottomNav";
import SignatureCanvas from 'react-native-signature-canvas';

export default function ContractSign() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { applicationId, contractId } = useLocalSearchParams();
  
  const [loading, setLoading] = useState(true);
  const [contract, setContract] = useState(null);
  const [landlordSignature, setLandlordSignature] = useState(null);
  const [step, setStep] = useState(1); // 1: Review, 2: Fill, 3: Sign
  const [formData, setFormData] = useState({
    start_date: "",
    end_date: "",
  });
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const [signature, setSignature] = useState(null);
  const [showSignatureCanvas, setShowSignatureCanvas] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const signatureRef = useRef(null);

  useEffect(() => {
    fetchOrCreateContract();
  }, []);

  const fetchOrCreateContract = async () => {
    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();

      if (!contractId) {
        Alert.alert("Error", "Contract ID not provided. Please try accepting the offer again.");
        setLoading(false);
        router.back();
        return;
      }

      // Fetch contract details using the contract ID
      const response = await fetch(`${baseUrl}/apply/contracts/${contractId}/`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const error = await response.json();
        Alert.alert("Error", error.detail || "Failed to load contract");
        setLoading(false);
        router.back();
        return;
      }

      const contractData = await response.json();
      setContract(contractData);
      setLandlordSignature(await loadPrivateImage(contractData.application?.block?.landlord_signature).catch(() => null));

      // seed dates from contract if present
      const seededStart = contractData.start_date ? new Date(`${contractData.start_date}T00:00:00`) : null;
      const seededEnd = contractData.end_date ? new Date(`${contractData.end_date}T00:00:00`) : null;
      setStartDate(seededStart);
      setEndDate(seededEnd);
      setFormData({
        start_date: contractData.start_date || "",
        end_date: contractData.end_date || "",
      });
    } catch (e) {
      console.error("Failed to fetch contract:", e);
      Alert.alert("Error", "Failed to load contract");
      router.back();
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (date) => {
    if (!date) return "";
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, "0");
    const day = `${date.getDate()}`.padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const normalizeDate = (date) => {
    if (!date) return null;
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const addDays = (date, days) => {
    const base = normalizeDate(date) || new Date();
    const result = new Date(base);
    result.setDate(result.getDate() + days);
    return result;
  };

  const handleDateChange = (field, event, selectedDate) => {
    if (event.type === "dismissed") {
      field === "start" ? setShowStartPicker(false) : setShowEndPicker(false);
      return;
    }

    const today = normalizeDate(new Date());
    const currentDate = normalizeDate(selectedDate || new Date());
    if (!currentDate) return;

    if (field === "start") {
      if (currentDate < today) {
        Alert.alert("Invalid date", "Start date cannot be in the past.");
        setShowStartPicker(false);
        return;
      }

      setShowStartPicker(false);
      setStartDate(currentDate);
      setFormData((prev) => ({ ...prev, start_date: formatDate(currentDate) }));
    } else {
      const base = startDate ? normalizeDate(startDate) : today;
      if (currentDate <= base) {
        Alert.alert("Invalid date", "End date must be after the start date.");
        setShowEndPicker(false);
        return;
      }

      setShowEndPicker(false);
      setEndDate(currentDate);
      setFormData((prev) => ({ ...prev, end_date: formatDate(currentDate) }));
    }
  };

  const calculateMonths = (start, end) => {
    if (!start || !end || end <= start) return null;
    const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();
    const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
    const anniversaryDay = Math.min(start.getDate(), lastDay);
    return Math.max(1, months + (end.getDate() > anniversaryDay ? 1 : 0));
  };

  const saveFormData = async () => {
    if (!formData.start_date || !formData.end_date) {
      Alert.alert("Validation", "Please select start and end dates");
      return;
    }

    const today = normalizeDate(new Date());
    const start = normalizeDate(startDate);
    const end = normalizeDate(endDate);
    if (!start || !end) {
      Alert.alert("Validation", "Please select valid dates");
      return;
    }

    if (start < today) {
      Alert.alert("Validation", "Start date cannot be in the past.");
      return;
    }

    if (end <= start) {
      Alert.alert("Validation", "End date must be after the start date.");
      return;
    }

    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();

      const response = await fetch(`${baseUrl}/apply/contracts/${contract.id}/fill/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          start_date: formData.start_date,
          end_date: formData.end_date,
        }),
      });

      if (!response.ok) {
        const contentType = response.headers.get("content-type") || "";
        let message = "Failed to save form data";
        try {
          if (contentType.includes("application/json")) {
            const error = await response.json();
            message = error.detail || JSON.stringify(error);
          } else {
            const text = await response.text();
            message = text || message;
          }
        } catch (parseErr) {
          message = `${message} (status ${response.status})`;
        }
        Alert.alert("Error", `${message}\n(status ${response.status})`);
        return;
      }

      const updatedContract = await response.json();
      setStayMonths(months);
      setContract(updatedContract.contract || updatedContract);
      setStep(3); // Move to signing step
    } catch (e) {
      console.error("Failed to save form data:", e);
      Alert.alert("Error", "Failed to save form data");
    }
  };

  const handleSignatureDraw = (signatureBase64) => {
    setSignature({ type: "image", uri: signatureBase64, data: signatureBase64 });
    setShowSignatureCanvas(false);
  };

  const clearSignature = () => {
    setSignature(null);
    if (signatureRef.current) {
      signatureRef.current.clearSignature();
    }
  };

  const finalizeContract = async () => {
    if (!signature) {
      Alert.alert("Error", "Please provide your signature");
      return;
    }

    setSubmitting(true);
    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();

      const formData = new FormData();

      // Signature canvas returns base64 string with data:image/png;base64, prefix
      const base64Data = signature.uri.replace(/^data:image\/\w+;base64,/, '');
      const filename = `signature_${Date.now()}.png`;
      const fileUri = `${FileSystem.documentDirectory}${filename}`;
      
      // Write base64 to file
      await FileSystem.writeAsStringAsync(fileUri, base64Data, {
        // Some environments don't expose EncodingType.Base64; the literal works universally
        encoding: "base64",
      });

      formData.append("signature_image", {
        uri: fileUri,
        type: "image/png",
        name: filename,
      });

      const response = await fetch(`${baseUrl}/apply/contracts/${contract.id}/finalize/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) {
        if (contentType.includes("application/json")) {
          const error = await response.json();
          Alert.alert("Error", error.detail || JSON.stringify(error));
        } else {
          const errorText = await response.text();
          Alert.alert("Error", `Request failed (${response.status}). ${errorText.slice(0, 300)}`);
        }
        setSubmitting(false);
        return;
      }

      Alert.alert("Success", "Contract signed successfully! Now proceed to payment.", [
        {
          text: "Make Payment",
          onPress: () => {
            router.push({
              pathname: "/(tenant)/Payment",
              params: {
                applicationId: applicationId.toString(),
                contractId: contractId.toString(),
              },
            });
          },
        },
      ]);
    } catch (e) {
      console.error("Failed to finalize contract:", e);
      Alert.alert("Error", "Failed to finalize contract: " + e.message);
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

  const pricePerMonth = Number(contract.application?.block?.bedspace_price || 0);
  const stayMonths = calculateMonths(startDate, endDate);
  const totalAmount = stayMonths && pricePerMonth ? (pricePerMonth * stayMonths).toFixed(2) : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 20 }]}>
        <TouchableOpacity
          onPress={() => {
            if (step > 1) {
              setStep(step - 1);
            } else {
              router.back();
            }
          }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.textDark} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textDark }]}>Contract Signing</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!showSignatureCanvas}
      >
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
                Please review all contract details below before signing.
              </Text>

              {/* Applicant Section */}
              <Text style={[styles.subsectionTitle, { color: colors.textDark }]}>Applicant Information</Text>
              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Name</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.first_name} {contract.application?.applicant?.last_name}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Email</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.email}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>NRC Number</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.nrc_number || "N/A"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Phone Number</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.phone || "N/A"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>University</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.university || "N/A"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Program</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.applicant?.study_program || "N/A"}
                </Text>
              </View>

              {/* Hostel Section */}
              <Text style={[styles.subsectionTitle, { color: colors.textDark }]}>Hostel Information</Text>
              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Block Name</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.block?.name}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Landlord</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.block?.owner?.first_name} {contract.application?.block?.owner?.last_name}
                </Text>
              </View>

              {landlordSignature && (
                <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Landlord Signature</Text>
                  <Image
                    source={{ uri: landlordSignature }}
                    style={styles.signatureImage}
                    resizeMode="contain"
                  />
                </View>
              )}

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Caretaker Name</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.block?.caretaker_name || "N/A"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Caretaker Contact</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {contract.application?.block?.caretaker_number || contract.application?.block?.caretaker_phone || "N/A"}
                </Text>
              </View>

              {/* Terms and Rules Section */}
              {contract.application?.block?.hostel_terms && (
                <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Hostel Terms</Text>
                  <View style={{ marginTop: 8 }}>
                    {contract.application.block.hostel_terms
                      .replace(/[\[\]"]/g, '')
                      .split(/[\n,;]+/)
                      .filter(t => t.trim())
                      .map((term, index) => (
                        <Text key={index} style={[styles.listItem, { color: colors.textDark }]}>
                          {index + 1}. {term.trim()}
                        </Text>
                      ))}
                  </View>
                </View>
              )}

              {contract.application?.block?.rules && (
                <View style={styles.infoGroup}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Hostel Rules</Text>
                  <View style={{ marginTop: 8 }}>
                    {contract.application.block.rules
                      .replace(/[\[\]"]/g, '')
                      .split(/[\n,;]+/)
                      .filter(r => r.trim())
                      .map((rule, index) => (
                        <Text key={index} style={[styles.listItem, { color: colors.textDark }]}>
                          {index + 1}. {rule.trim()}
                        </Text>
                      ))}
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[styles.proceedButton, { backgroundColor: colors.primary }]}
                onPress={() => setStep(2)}
              >
                <Text style={styles.proceedButtonText}>I Agree, Set Dates</Text>
                <Ionicons name="arrow-forward" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Step 2: Fill Details */}
        {step === 2 && (
          <View style={styles.stepContent}>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Set Accommodation Dates</Text>
              <Text style={[styles.sectionText, { color: colors.textMuted }]}>
                Enter your check-in and check-out dates for this accommodation.
              </Text>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: colors.textDark }]}>Start Date (Check-in) *</Text>
                <TouchableOpacity
                  style={[
                    styles.datePickerButton,
                    {
                      backgroundColor: colors.inputBackground,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => setShowStartPicker(true)}
                >
                  <Text style={[styles.datePickerText, { color: formData.start_date ? colors.textDark : colors.textMuted }]}>
                    {formData.start_date || "Select start date"}
                  </Text>
                  <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <View style={styles.formGroup}>
                <Text style={[styles.label, { color: colors.textDark }]}>End Date (Check-out) *</Text>
                <TouchableOpacity
                  style={[
                    styles.datePickerButton,
                    {
                      backgroundColor: colors.inputBackground,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => setShowEndPicker(true)}
                >
                  <Text style={[styles.datePickerText, { color: formData.end_date ? colors.textDark : colors.textMuted }]}>
                    {formData.end_date || "Select end date"}
                  </Text>
                  <Ionicons name="calendar-outline" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              {stayMonths && (
                <View style={[styles.infoGroup, { borderBottomColor: colors.border, borderBottomWidth: 0 }]}> 
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Stay Duration</Text>
                  <Text style={[styles.infoValue, { color: colors.textDark }]}>{stayMonths} month{stayMonths > 1 ? "s" : ""}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.proceedButton, { backgroundColor: colors.primary }]}
                onPress={saveFormData}
              >
                <Text style={styles.proceedButtonText}>Continue to Sign</Text>
                <Ionicons name="arrow-forward" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Step 3: Sign Contract */}
        {step === 3 && (
          <View style={styles.stepContent}>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Summary</Text>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Total Months</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {stayMonths || "Select dates to calculate"}
                </Text>
              </View>

              <View style={[styles.infoGroup, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Bedspace Price per Month</Text>
                <Text style={[styles.infoValue, { color: colors.textDark }]}>
                  {pricePerMonth ? `ZMW ${pricePerMonth}` : "N/A"}
                </Text>
              </View>

              {contract.application?.block?.bedspace_price && (
                <View style={[styles.infoGroup, { borderBottomColor: colors.border, borderBottomWidth: 0 }]}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Estimated Total</Text>
                  <Text style={[styles.infoValue, { color: colors.textDark }]}>
                    {totalAmount && stayMonths ? `ZMW ${totalAmount}` : "Select dates"}
                  </Text>
                </View>
              )}

              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Sign Contract</Text>
              <Text style={[styles.helpText, { color: colors.textMuted, marginBottom: 12 }]}>
                Your signature will be used to finalize this contract
              </Text>

              {!showSignatureCanvas && !signature ? (
                <TouchableOpacity
                  style={[styles.signaturePlaceholder, { backgroundColor: colors.inputBackground }]}
                  onPress={() => setShowSignatureCanvas(true)}
                >
                  <MaterialIcons name="draw" size={36} color={colors.textMuted} />
                  <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
                    Tap to draw your signature
                  </Text>
                  <Text style={[styles.uploadSubtext, { color: colors.textMuted }]}>
                    Draw your signature in the white area
                  </Text>
                </TouchableOpacity>
              ) : showSignatureCanvas ? (
                <View style={styles.signatureCanvasContainer}>
                  <SignatureCanvas
                    ref={signatureRef}
                    onOK={handleSignatureDraw}
                    onClear={() => setSignature(null)}
                    descriptionText="Sign above"
                    clearText="Clear"
                    confirmText="Save"
                    webStyle={`.m-signature-pad--footer {display: none; margin: 0px;}`}
                    style={styles.signatureCanvas}
                    backgroundColor={colors.inputBackground}
                    penColor={colors.textDark}
                  />
                  <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 12 }}>
                    <TouchableOpacity
                      style={styles.signatureActionButton}
                      onPress={() => {
                        if (signatureRef.current) signatureRef.current.clearSignature();
                        setSignature(null);
                      }}
                    >
                      <MaterialIcons name="delete" size={18} color="#ef4444" />
                      <Text style={[styles.signatureActionText, { color: "#ef4444" }]}>Clear</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.signatureActionButton}
                      onPress={() => {
                        if (signatureRef.current) signatureRef.current.readSignature();
                      }}
                    >
                      <MaterialIcons name="check-circle" size={18} color={colors.primary} />
                      <Text style={[styles.signatureActionText, { color: colors.primary }]}>Save</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.signatureActionButton}
                      onPress={() => setShowSignatureCanvas(false)}
                    >
                      <MaterialIcons name="close" size={18} color={colors.textDark} />
                      <Text style={[styles.signatureActionText, { color: colors.textDark }]}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.signaturePreviewContainer}>
                  <Image source={{ uri: signature.uri }} style={styles.signaturePreview} resizeMode="contain" />
                  <View style={styles.signatureActions}>
                    <TouchableOpacity style={styles.signatureActionButton} onPress={() => setShowSignatureCanvas(true)}>
                      <MaterialIcons name="edit" size={18} color={colors.primary} />
                      <Text style={[styles.signatureActionText, { color: colors.primary }]}>Redraw</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.signatureActionButton} onPress={clearSignature}>
                      <MaterialIcons name="delete" size={18} color="#ef4444" />
                      <Text style={[styles.signatureActionText, { color: "#ef4444" }]}>Clear</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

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

      {showStartPicker && (
        <DateTimePicker
          value={startDate || new Date()}
          mode="date"
          display="calendar"
          minimumDate={new Date()}
          onChange={(event, date) => handleDateChange("start", event, date)}
        />
      )}

      {showEndPicker && (
        <DateTimePicker
          value={endDate || new Date()}
          mode="date"
          display="calendar"
          minimumDate={addDays(startDate || new Date(), 1)}
          onChange={(event, date) => handleDateChange("end", event, date)}
        />
      )}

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
  subsectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginTop: 16,
    marginBottom: 12,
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
  datePickerButton: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  datePickerText: {
    fontSize: 14,
    fontWeight: "600",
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
  signatureImage: {
    width: 200,
    height: 60,
    marginTop: 8,
  },
  signatureDisplay: {
    alignItems: "center",
  },
  signatureImage: {
    width: 200,
    height: 100,
  },
  signatureText: {
    fontSize: 20,
    fontWeight: "700",
    fontStyle: "italic",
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
  listItem: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    paddingLeft: 4,
  },
  signatureCanvasContainer: {
    marginVertical: 16,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#fff",
  },
  signatureCanvas: {
    width: "100%",
    height: 250,
  },
  signatureActions: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 8,
  },
  signatureActionButton: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
  },
  signatureActionText: {
    fontSize: 14,
    fontWeight: "600",
    marginLeft: 4,
  },
  signaturePlaceholder: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#ccc",
    borderRadius: 8,
    padding: 40,
    minHeight: 150,
    justifyContent: "center",
    alignItems: "center",
    marginVertical: 16,
  },
  signaturePreviewContainer: {
    marginVertical: 16,
  },
  signaturePreview: {
    width: "100%",
    height: 120,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    backgroundColor: "#f9fafb",
  },
  placeholderText: {
    fontSize: 14,
    marginTop: 12,
    fontWeight: "600",
  },
  uploadSubtext: {
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  helpText: {
    fontSize: 13,
    lineHeight: 18,
  },
});
