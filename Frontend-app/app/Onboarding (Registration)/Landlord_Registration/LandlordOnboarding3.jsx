/*
Overview:
- Landlord onboarding step 3.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles additional landlord info/validation; routed via Expo Router.
*/

// app//Onboarding (Registration)/Landlord_Registration/LandlordOnboarding3.jsx
import React, { useState, useMemo, useRef } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Image,
  Alert,
  Linking,
} from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from 'expo-image-manipulator';
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";
import SignatureCanvas from 'react-native-signature-canvas';

export default function LandlordOnboarding3() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [password, setPassword] = useState(params.password || "");
  const [confirmPassword, setConfirmPassword] = useState(params.password2 || "");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  
  const [signatureMode, setSignatureMode] = useState("draw"); // "draw" or "upload"
  const [signature, setSignature] = useState(params.signature || null);
  const [signatureAccepted, setSignatureAccepted] = useState(params.signatureAccepted === "true");
  const [showSignatureCanvas, setShowSignatureCanvas] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(params.acceptedTerms === "true");
  
  const signatureRef = useRef();

  const styles = useMemo(() => createStyles(colors), [colors]);

  // Password strength checker
  const checkPasswordStrength = (pwd) => {
    const checks = {
      length: pwd.length >= 8,
      uppercase: /[A-Z]/.test(pwd),
      lowercase: /[a-z]/.test(pwd),
      number: /[0-9]/.test(pwd),
      special: /[!@#$%^&*(),.?":{}|<>]/.test(pwd),
    };
    const score = Object.values(checks).filter(Boolean).length;
    let strength = "weak";
    let strengthColor = "#ef4444";
    if (score === 5) { strength = "very strong"; strengthColor = "#10b981"; }
    else if (score === 4) { strength = "strong"; strengthColor = "#22c55e"; }
    else if (score === 3) { strength = "moderate"; strengthColor = "#f59e0b"; }
    else if (score === 2) { strength = "weak"; strengthColor = "#ef4444"; }
    else { strength = "very weak"; strengthColor = "#dc2626"; }
    return { checks, strength, strengthColor, score };
  };

  const passwordStrength = useMemo(() => checkPasswordStrength(password), [password]);

  const hasUniqueCharacters = (pwd) => {
    const uniqueChars = new Set(pwd).size;
    return uniqueChars >= 4;
  };

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (text && confirmPassword && text !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
    }
    if (text) {
      const strength = checkPasswordStrength(text);
      if (strength.score < 3) setPasswordError("Password is too weak");
      else if (!hasUniqueCharacters(text)) setPasswordError("Password must contain at least 4 unique characters");
      else setPasswordError("");
    } else setPasswordError("");
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (text && password && text !== password) setConfirmPasswordError("Passwords do not match");
    else setConfirmPasswordError("");
  };

  // Signature functions
  const handleSignatureDraw = (signatureBase64) => {
    setSignature(signatureBase64);
    setShowSignatureCanvas(false);
  };

  const extractSignatureFromImage = async (imageUri) => {
    setIsProcessingImage(true);
    try {
      // Process the image to extract signature
      const processedImage = await ImageManipulator.manipulateAsync(
        imageUri,
        [
          { resize: { width: 800 } }, // Resize for processing
          { crop: { originX: 0, originY: 0, width: 800, height: 200 } }, // Extract top portion (where signature usually is)
          { grayscale: {} }, // Convert to grayscale
          { contrast: 1.5 }, // Increase contrast
          { brightness: 0.2 }, // Adjust brightness
        ],
        { compress: 0.8, format: ImageManipulator.SaveFormat.PNG, base64: true }
      );

      setSignature(`data:image/png;base64,${processedImage.base64}`);
      Alert.alert("Success", "Signature extracted from image successfully!");
    } catch (error) {
      console.error("Error processing image:", error);
      Alert.alert("Error", "Failed to extract signature. Please try drawing it instead.");
    } finally {
      setIsProcessingImage(false);
    }
  };

  const pickSignatureImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [3, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      // Ask if they want to extract signature or use the full image
      Alert.alert(
        "Signature Extraction",
        "Do you want to extract the signature from this image?",
        [
          {
            text: "Extract Signature",
            onPress: () => extractSignatureFromImage(result.assets[0].uri),
          },
          {
            text: "Use Full Image",
            onPress: () => setSignature(result.assets[0].uri),
          },
          {
            text: "Cancel",
            style: "cancel",
          },
        ]
      );
    }
  };

  const clearSignature = () => {
    setSignature(null);
    if (signatureRef.current) {
      signatureRef.current.clearSignature();
    }
  };

  const handleNext = () => {
    const isPasswordValid = passwordStrength.score >= 3 && hasUniqueCharacters(password);
    const doPasswordsMatch = password === confirmPassword && password !== "";
    const hasSignature = signature !== null;
    const hasAcceptedTerms = acceptedTerms;

    if (!isPasswordValid) { 
      setPasswordError("Password does not meet requirements"); 
      return; 
    }
    if (!doPasswordsMatch) { 
      setConfirmPasswordError("Passwords do not match"); 
      return; 
    }
    if (!hasSignature) { 
      Alert.alert("Signature Required", "Please provide your digital signature.");
      return; 
    }
    if (!hasAcceptedTerms) { 
      Alert.alert("Terms Required", "Please agree to the Terms and Conditions.");
      return; 
    }

    updateDraft({
      password,
      password2: confirmPassword,
      signature,
      signatureAccepted: "true",
      acceptedTerms: "true",
    });

    // If coming from review, go back to review; otherwise continue to next step
    if (params.fromReview === "true") {
      router.replace({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding4" });
    } else {
      router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding4" });
    }
  };

  const openTermsLink = () => {
    // Replace with your actual terms and conditions URL
    Linking.openURL("...");
  };

  const isFormValid = () => {
    return (
      password &&
      !passwordError &&
      confirmPassword &&
      !confirmPasswordError &&
      password === confirmPassword &&
      passwordStrength.score >= 3 &&
      hasUniqueCharacters(password) &&
      signature !== null &&
      acceptedTerms
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" scrollEnabled={!showSignatureCanvas}>
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={3} total={4} />
          <Text style={styles.header}>Secure Your Account</Text>
          <Text style={styles.sub}>
            Create a secure login and digital signature for legal contracts.
          </Text>

          {/* Create Password */}
          <Text style={styles.fieldLabel}>Create Password</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[
                styles.input,
                passwordError && styles.inputError,
                { borderColor: passwordError ? "#ef4444" : colors.border },
              ]}
              placeholder="Create a password"
              placeholderTextColor={colors.placeholder}
              value={password}
              onChangeText={handlePasswordChange}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowPassword((s) => !s)}
            >
              <MaterialIcons
                name={showPassword ? "visibility" : "visibility-off"}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          {passwordError ? <Text style={styles.errorText}>{passwordError}</Text> : null}

          {/* Password Strength Indicator */}
          {password && (
            <View style={styles.strengthContainer}>
              <View style={styles.strengthBar}>
                <View
                  style={[
                    styles.strengthFill,
                    {
                      width: `${(passwordStrength.score / 5) * 100}%`,
                      backgroundColor: passwordStrength.strengthColor,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.strengthText, { color: passwordStrength.strengthColor }]}>
                {passwordStrength.strength.charAt(0).toUpperCase() + passwordStrength.strength.slice(1)}
              </Text>
            </View>
          )}

          {/* Password Requirements */}
          {password && (
            <View style={styles.requirementsContainer}>
              <Text style={styles.requirementsTitle}>Password must contain:</Text>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.length ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.length ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.length ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  At least 8 characters
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.uppercase ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.uppercase ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.uppercase ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One uppercase letter
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.lowercase ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.lowercase ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.lowercase ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One lowercase letter
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.number ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.number ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.number ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One number
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={passwordStrength.checks.special ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={passwordStrength.checks.special ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: passwordStrength.checks.special ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  One special character
                </Text>
              </View>
              <View style={styles.requirementItem}>
                <MaterialIcons
                  name={hasUniqueCharacters(password) ? "check-circle" : "radio-button-unchecked"}
                  size={16}
                  color={hasUniqueCharacters(password) ? "#10b981" : colors.textMuted}
                />
                <Text
                  style={[
                    styles.requirementText,
                    {
                      color: hasUniqueCharacters(password) ? "#10b981" : colors.textMuted,
                    },
                  ]}
                >
                  At least 4 unique characters
                </Text>
              </View>
            </View>
          )}

          {/* Confirm Password */}
          <Text style={styles.fieldLabel}>Confirm Password</Text>
          <View style={styles.inputContainer}>
            <TextInput
              style={[
                styles.input,
                confirmPasswordError && styles.inputError,
                { borderColor: confirmPasswordError ? "#ef4444" : colors.border },
              ]}
              placeholder="Confirm your password"
              placeholderTextColor={colors.placeholder}
              value={confirmPassword}
              onChangeText={handleConfirmPasswordChange}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowConfirmPassword((s) => !s)}
            >
              <MaterialIcons
                name={showConfirmPassword ? "visibility" : "visibility-off"}
                size={22}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
          {confirmPasswordError ? (
            <Text style={styles.errorText}>{confirmPasswordError}</Text>
          ) : null}
          {confirmPassword && password === confirmPassword && !confirmPasswordError && (
            <Text style={[styles.helpText, { color: "#10b981" }]}>Passwords match</Text>
          )}

          {/* Separator */}
          <View style={styles.separator}>
            <View style={[styles.separatorLine, { backgroundColor: colors.border }]} />
            <Text style={[styles.separatorText, { color: colors.textMuted }]}>Digital Signature</Text>
            <View style={[styles.separatorLine, { backgroundColor: colors.border }]} />
          </View>

          {/* Digital Signature */}
          <Text style={styles.fieldLabel}>Digital Signature</Text>
          <Text style={[styles.helpText, { color: colors.textMuted, marginBottom: 12 }]}>
            Your signature will be used for legal contracts and agreements
          </Text>

          {/* Signature Mode Selector */}
          <View style={styles.signatureModeSelector}>
            <TouchableOpacity
              style={[
                styles.modeButton,
                signatureMode === "draw" && { backgroundColor: colors.primary + "20", borderColor: colors.primary },
                { borderColor: colors.border },
              ]}
              onPress={() => setSignatureMode("draw")}
            >
              <Text style={[styles.modeText, { color: signatureMode === "draw" ? colors.primary : colors.textDark }]}>
                Draw Signature
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeButton,
                signatureMode === "upload" && { backgroundColor: colors.primary + "20", borderColor: colors.primary },
                { borderColor: colors.border },
              ]}
              onPress={() => setSignatureMode("upload")}
            >
              <Text style={[styles.modeText, { color: signatureMode === "upload" ? colors.primary : colors.textDark }]}>
                Upload Signature
              </Text>
            </TouchableOpacity>
          </View>

          {/* Signature Canvas/Upload */}
          {signatureMode === "draw" ? (
            <>
              {!showSignatureCanvas && !signature ? (
                <TouchableOpacity
                  style={styles.signaturePlaceholder}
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
                  <Image source={{ uri: signature }} style={styles.signaturePreview} />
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
            </>
          ) : (
            <>
              {!signature ? (
                <TouchableOpacity 
                  style={styles.uploadButton} 
                  onPress={pickSignatureImage}
                  disabled={isProcessingImage}
                >
                  {isProcessingImage ? (
                    <>
                      <MaterialIcons name="hourglass-empty" size={36} color={colors.textMuted} />
                      <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
                        Processing image...
                      </Text>
                    </>
                  ) : (
                    <>
                      <MaterialIcons name="cloud-upload" size={36} color={colors.textMuted} />
                      <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
                        Tap to upload signature image
                      </Text>
                      <Text style={[styles.uploadSubtext, { color: colors.textMuted }]}>
                        JPG or PNG format • Signature will be extracted automatically
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.signaturePreviewContainer}>
                  <Image source={{ uri: signature }} style={styles.signaturePreview} />
                  <View style={styles.signatureActions}>
                    <TouchableOpacity style={[styles.signatureActionButton, { marginRight: 8 }]} onPress={pickSignatureImage}>
                      <MaterialIcons name="edit" size={18} color={colors.primary} />
                      <Text style={[styles.signatureActionText, { color: colors.primary }]}>Change</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.signatureActionButton, { marginRight: 8 }]} onPress={clearSignature}>
                      <MaterialIcons name="delete" size={18} color="#ef4444" />
                      <Text style={[styles.signatureActionText, { color: "#ef4444" }]}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </>
          )}

          {/* Signature Acceptance Checkbox */}
          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => setSignatureAccepted(!signatureAccepted)}
          >
            <View style={[
              styles.checkbox,
              { 
                borderColor: signatureAccepted ? colors.primary : colors.border,
                backgroundColor: signatureAccepted ? colors.primary : colors.inputBackground
              }
            ]}>
              {signatureAccepted && <MaterialIcons name="check" size={16} color="#fff" />}
            </View>
            <Text style={[styles.checkboxText, { color: colors.textDark }]}>
             This is a legal representation of my signature
            </Text>
          </TouchableOpacity>

          {/* Terms and Conditions Checkbox */}
          <TouchableOpacity
            style={styles.checkboxContainer}
            onPress={() => setAcceptedTerms(!acceptedTerms)}
          >
            <View style={[
              styles.checkbox,
              { 
                borderColor: acceptedTerms ? colors.primary : colors.border,
                backgroundColor: acceptedTerms ? colors.primary : colors.inputBackground
              }
            ]}>
              {acceptedTerms && <MaterialIcons name="check" size={16} color="#fff" />}
            </View>
            <View style={styles.termsTextContainer}>
              <Text style={[styles.checkboxText, { color: colors.textDark }]}>
                I agree to the{" "}
              </Text>
              <TouchableOpacity onPress={openTermsLink}>
                <Text style={[styles.termsLink, { color: colors.primary }]}>
                  Terms and Conditions
                </Text>
              </TouchableOpacity>
              <Text style={[styles.checkboxText, { color: colors.textDark }]}>
                {" "}of the service
              </Text>
            </View>
          </TouchableOpacity>

          {/* Next Button */}
          <TouchableOpacity
            style={[
              styles.next,
              {
                backgroundColor: isFormValid() ? colors.primary : colors.border,
                opacity: isFormValid() ? 1 : 0.6,
              },
            ]}
            onPress={handleNext}
            disabled={!isFormValid()}
          >
            <Text style={styles.nextText}>
              {params.fromReview === "true" ? "Save & Return to Review" : "Next"}
            </Text>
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
    header: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textDark,
      marginTop: 6,
      marginBottom: 6,
      textAlign: "center",
    },
    sub: { color: colors.textMuted, marginBottom: 12, textAlign: "center" },
    fieldLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textDark,
      marginBottom: 4,
      marginLeft: 2,
      marginTop: 10,
    },
    helpText: {
      fontSize: 12,
      marginLeft: 4,
      marginTop: -4,
      marginBottom: 6,
    },
    inputContainer: {
      position: "relative",
      flexDirection: "row",
      alignItems: "center",
    },
    input: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      padding: 12,
      paddingRight: 45,
      fontSize: 14,
      backgroundColor: colors.inputBackground,
      color: colors.textDark,
      marginBottom: 6,
    },
    inputError: {
      borderColor: "#ef4444",
    },
    eyeIcon: {
      position: "absolute",
      right: 12,
      padding: 4,
    },
    errorText: {
      color: "#ef4444",
      fontSize: 12,
      marginLeft: 4,
      marginTop: -4,
      marginBottom: 6,
    },
    strengthContainer: {
      marginBottom: 12,
      marginTop: 4,
    },
    strengthBar: {
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
      overflow: "hidden",
      marginBottom: 4,
    },
    strengthFill: {
      height: "100%",
      borderRadius: 2,
    },
    strengthText: {
      fontSize: 12,
      fontWeight: "600",
    },
    requirementsContainer: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 12,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    requirementsTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textDark,
      marginBottom: 8,
    },
    requirementItem: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 6,
    },
    requirementText: {
      fontSize: 12,
      marginLeft: 8,
    },
    
    // Separator Styles
    separator: {
      flexDirection: "row",
      alignItems: "center",
      marginVertical: 24,
    },
    separatorLine: {
      flex: 1,
      height: 1,
    },
    separatorText: {
      fontSize: 12,
      fontWeight: "600",
      marginHorizontal: 12,
      backgroundColor: colors.background,
      paddingHorizontal: 8,
    },
    
    // Signature Styles
    signatureModeSelector: {
      flexDirection: "row",
      marginBottom: 12,
    },
    modeButton: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 6,
      padding: 10,
      alignItems: "center",
      marginHorizontal: 4,
    },
    modeText: {
      fontSize: 14,
      fontWeight: "600",
    },
    signaturePlaceholder: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 30,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: "dashed",
      marginBottom: 12,
    },
    uploadButton: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 30,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: "dashed",
      marginBottom: 12,
    },
    placeholderText: {
      fontSize: 14,
      marginTop: 12,
      textAlign: "center",
    },
    uploadSubtext: {
      fontSize: 12,
      marginTop: 4,
      textAlign: "center",
    },
    signatureCanvasContainer: {
      height: 200,
      backgroundColor: colors.inputBackground,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
      overflow: "hidden",
    },
    signatureCanvas: {
      flex: 1,
      height: 150,
    },
    signaturePreviewContainer: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
    },
    signaturePreview: {
      width: "100%",
      height: 80,
      resizeMode: "contain",
      marginBottom: 12,
    },
    signatureActions: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 20,
    },
    signatureActionButton: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 6,
      backgroundColor: colors.inputBackground,
    },
    signatureActionText: {
      fontSize: 12,
      fontWeight: "600",
      marginLeft: 4,
    },
    
    // Checkbox Styles
    checkboxContainer: {
      flexDirection: "row",
      alignItems: "flex-start",
      marginBottom: 12,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderWidth: 2,
      borderRadius: 4,
      marginRight: 10,
      marginTop: 2,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxText: {
      fontSize: 13,
      lineHeight: 18,
    },
    termsTextContainer: {
      flex: 1,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
    },
    termsLink: {
      fontSize: 13,
      fontWeight: "600",
      textDecorationLine: "underline",
      lineHeight: 18,
    },
    
    // Next Button
    next: {
      paddingVertical: 14,
      borderRadius: 8,
      alignItems: "center",
      marginTop: 8,
      marginBottom: 30,
    },
    nextText: { color: "#fff", fontWeight: "700" },
  });
}