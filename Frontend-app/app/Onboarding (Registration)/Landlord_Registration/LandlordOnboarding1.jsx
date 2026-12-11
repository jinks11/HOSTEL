/*
Overview:
- Landlord onboarding step 1.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Collects initial landlord details; routed via Expo Router.
*/

// app//Onboarding (Registration)/Landlord_Registration/LandlordOnboarding1.jsx
import React, { useState, useMemo } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Platform,
  KeyboardAvoidingView,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import * as ImagePicker from "expo-image-picker";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";

export default function LandlordOnboarding1() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [name, setName] = useState(params.name || "");
  const [nrc, setNrc] = useState(params.nrc || "");
  const [passport, setPassport] = useState(params.passport || "");
  const [gender, setGender] = useState(params.gender || "");
  const [phone, setPhone] = useState(params.phone || "");
  const [email, setEmail] = useState(params.email || "");
  const [emailError, setEmailError] = useState("");
  const [profileImage, setProfileImage] = useState(params.profile_picture || params.profileImage || null);
  const [showGenderDropdown, setShowGenderDropdown] = useState(false);
  const [nrcError, setNrcError] = useState("");
  const [nameError, setNameError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [idType, setIdType] = useState(params.idType || "nrc"); // "nrc" or "passport"

  const styles = useMemo(() => createStyles(colors), [colors]);

   const handleEmailChange = (text) => {
    setEmail(text);
    setEmailError(text && !/^\S+@\S+\.\S+$/.test(text.trim()) ? "Invalid email format" : "");
  };

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setProfileImage(result.assets[0].uri);
    }
  };

  const takePicture = async () => {
    let result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setProfileImage(result.assets[0].uri);
    }
  };

  const handleNrcChange = (text) => {
    let digits = text.replace(/\D/g, "");
    if (digits.length > 6 && digits.length <= 8) {
      digits = digits.slice(0, 6) + "/" + digits.slice(6);
    } else if (digits.length > 8) {
      digits = digits.slice(0, 6) + "/" + digits.slice(6, 8) + "/" + digits.slice(8, 9);
    }
    setNrc(digits);
    const nrcPattern = /^\d{6}\/\d{2}\/\d{1}$/;
    setNrcError(nrcPattern.test(digits) || digits === "" ? "" : "Invalid NRC");
  };

  const handleNameChange = (text) => {
    // Allow letters and spaces only
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setName(filtered);
    setNameError(filtered && filtered.trim().length <= 3 ? "Name must be at least 4 letters" : "");
  };

  const handlePhoneChange = (text) => {
    // Allow digits only and limit to 10
    const digits = text.replace(/\D/g, "").slice(0, 10);
    setPhone(digits);
    setPhoneError(digits && digits.length !== 10 ? "Phone must be 10 digits" : "");
  };

  const isFormValid = () => {
    const nameValid = name && name.trim().length > 3;
    const idValid = idType === "nrc" ? (nrc && !nrcError) : (passport && passport.trim() !== "");
    const phoneValid = phone && phone.length === 10 && !phoneError;
    const genderValid = gender && gender.trim() !== "";
    const emailValid = email && /^\S+@\S+\.\S+$/.test(email.trim());
    return nameValid && idValid && phoneValid && genderValid && emailValid;
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={[styles.page]} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={1} total={4} />
          <Text style={styles.header}>About the Landlord</Text>
          <Text style={styles.sub}>Let's set up your Landlord profile so your hostel listings are verified and trusted.</Text>

          <Text style={styles.fieldLabel}>Upload Profile Picture</Text>
          <View style={styles.uploadBox}>
            <TouchableOpacity style={styles.cloudBtn} onPress={pickImage}>
              <Image source={require("../../../assets/cloud-upload.png")} style={styles.cloudIcon} resizeMode="contain" />
              <Text style={styles.uploadText}>Tap to Upload Photo</Text>
            </TouchableOpacity>
            <Text style={{ color: colors.textMuted, marginVertical: 6 }}>or</Text>
            <TouchableOpacity style={styles.takeBtn} onPress={takePicture}>
              <Text style={styles.takeBtnText}>Take Picture</Text>
            </TouchableOpacity>
            {profileImage && (
              <View style={styles.imageContainer}>
                <Image source={{ uri: profileImage }} style={styles.profilePreview} />
                <TouchableOpacity 
                  style={styles.cancelButton}
                  onPress={() => setProfileImage(null)}
                >
                  <MaterialIcons name="close" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          <Text style={styles.fieldLabel}>Full Name</Text>
          <TextInput
            style={[styles.input, nameError && { borderColor: "#ef4444" }]}
            placeholder="Full Name"
            placeholderTextColor={colors.placeholder}
            value={name}
            onChangeText={handleNameChange}
          />
          {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}

          <Text style={styles.fieldLabel}>ID Type</Text>
          <View style={styles.row}>
            <TouchableOpacity
              style={[
                styles.idTypeButton,
                idType === "nrc" && { backgroundColor: colors.primary + "20", borderColor: colors.primary },
                { borderColor: colors.border },
              ]}
              onPress={() => {
                setIdType("nrc");
                setPassport("");
              }}
            >
              <Text style={[styles.idTypeText, { color: idType === "nrc" ? colors.primary : colors.textDark }]}>
                NRC
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.idTypeButton,
                idType === "passport" && { backgroundColor: colors.primary + "20", borderColor: colors.primary },
                { borderColor: colors.border },
              ]}
              onPress={() => {
                setIdType("passport");
                setNrc("");
                setNrcError("");
              }}
            >
              <Text style={[styles.idTypeText, { color: idType === "passport" ? colors.primary : colors.textDark }]}>
                Passport
              </Text>
            </TouchableOpacity>
          </View>

          {idType === "nrc" ? (
            <>
              <Text style={styles.fieldLabel}>NRC Number</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 123456/78/9"
                placeholderTextColor={colors.placeholder}
                value={nrc}
                onChangeText={handleNrcChange}
                keyboardType="numeric"
              />
              {nrcError ? <Text style={styles.errorText}>{nrcError}</Text> : null}
            </>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Passport Number</Text>
              <TextInput
                style={styles.input}
                placeholder="Passport Number"
                placeholderTextColor={colors.placeholder}
                value={passport}
                onChangeText={setPassport}
              />
            </>
          )}

          <View style={{ marginBottom: 12 }}>
            <Text style={styles.fieldLabel}>Gender (Optional)</Text>
            <TouchableOpacity style={[styles.smallInput, styles.inputWithIcon]} onPress={() => setShowGenderDropdown((prev) => !prev)} activeOpacity={0.8}>
              <Text style={{ color: gender ? colors.textDark : colors.textMuted }}>{gender ? gender.charAt(0).toUpperCase() + gender.slice(1) : "Select Gender"}</Text>
              <MaterialIcons name="arrow-drop-down" size={26} color={colors.textMuted} />
            </TouchableOpacity>

            {showGenderDropdown && (
              <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <TouchableOpacity onPress={() => { setGender("male"); setShowGenderDropdown(false); }}>
                  <Text style={[styles.dropdownItem, { color: colors.textDark }]}>Male</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setGender("female"); setShowGenderDropdown(false); }}>
                  <Text style={[styles.dropdownItem, { color: colors.textDark }]}>Female</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <Text style={styles.fieldLabel}>Phone Number</Text>
          <TextInput
            style={[styles.input, phoneError && { borderColor: "#ef4444" }]}
            placeholder="Phone Number"
            placeholderTextColor={colors.placeholder}
            value={phone}
            onChangeText={handlePhoneChange}
            keyboardType="phone-pad"
            maxLength={10}
          />
          {phoneError ? <Text style={styles.errorText}>{phoneError}</Text> : null}

          <Text style={styles.fieldLabel}>Email Address</Text>
                    <TextInput
                      style={[styles.input, emailError && { borderColor: "#ef4444" }]}
                      placeholder="Email Address"
                      placeholderTextColor={colors.placeholder}
                      value={email}
                      onChangeText={handleEmailChange}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                    {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}

          <TouchableOpacity
            style={[styles.next, { backgroundColor: isFormValid() ? colors.primary : colors.border, opacity: isFormValid() ? 1 : 0.6 }]}
            onPress={() => {
              if (!isFormValid()) return;
              updateDraft({
                name,
                nrc: idType === "nrc" ? nrc : "",
                passport: idType === "passport" ? passport : "",
                idType,
                gender,
                phone,
                email,
                profile_picture: profileImage,
              });
              // If coming from review, go back to review; otherwise continue to next step
              if (params.fromReview === "true") {
                router.replace({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding4" });
              } else {
                router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding2" });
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
    uploadBox: { backgroundColor: colors.card, borderRadius: 8, padding: 18, alignItems: "center", marginBottom: 18, borderWidth: 1, borderColor: colors.border },
    cloudBtn: { alignItems: "center", marginBottom: 4 },
    cloudIcon: { width: 36, height: 36, marginBottom: 6, tintColor: colors.textMuted },
    uploadText: { color: colors.textMuted, fontSize: 13, marginBottom: 2 },
    takeBtn: { backgroundColor: colors.primary, borderRadius: 6, paddingVertical: 8, paddingHorizontal: 24, marginTop: 2 },
    takeBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
    imageContainer: { position: "relative", alignItems: "center", justifyContent: "center", marginTop: 16 },
    profilePreview: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: colors.primary },
    cancelButton: { position: "absolute", top: -8, right: -8, backgroundColor: "#265a96ff", borderRadius: 20, width: 32, height: 32, justifyContent: "center", alignItems: "center" },
    input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: 12, fontSize: 14, backgroundColor: colors.inputBackground, color: colors.textDark, marginBottom: 6 },
    row: { flexDirection: "row", marginBottom: 12 },
    smallInput: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: 12, fontSize: 14, backgroundColor: colors.inputBackground, minHeight: 48 },
    inputWithIcon: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    dropdown: { position: "absolute", top: 68, left: 0, right: 0, borderWidth: 1, borderRadius: 6, zIndex: 10, elevation: 3 },
    dropdownItem: { padding: 15, fontSize: 14 },
    idTypeButton: { flex: 1, borderWidth: 1, borderRadius: 6, padding: 12, alignItems: "center", marginHorizontal: 4 },
    idTypeText: { fontSize: 14, fontWeight: "600" },
    next: { paddingVertical: 14, borderRadius: 8, alignItems: "center", marginTop: 18, marginBottom: 30 },
    nextText: { color: "#fff", fontWeight: "700" },
    errorText: { color: "red", fontSize: 12, marginLeft: 4, marginTop: -4, marginBottom: 6 },
  });
}

