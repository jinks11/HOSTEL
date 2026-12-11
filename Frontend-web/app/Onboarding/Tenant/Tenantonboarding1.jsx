// app/TenantOnboarding1.jsx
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
import DatePickerField from "../../../components/DatePickerField";
import { useTheme } from "../../../contexts/ThemeContext";

export default function TenantOnboarding1() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  const [name, setName] = useState(params.name || "");
  const [nrc, setNrc] = useState(params.nrc || "");
  const [passport, setPassport] = useState(params.passport || "");
  const [dob, setDob] = useState(params.dob || "");
  const [gender, setGender] = useState(params.gender || "");
  const [profileImage, setProfileImage] = useState(
    params.profile_picture || params.profileImage || null,
  );
  const [showGenderDropdown, setShowGenderDropdown] = useState(false);
  const [nrcError, setNrcError] = useState("");
  const [idType, setIdType] = useState(params.idType || "nrc");

  const styles = useMemo(() => createStyles(colors), [colors]);

  const pickImage = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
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
      digits =
        digits.slice(0, 6) +
        "/" +
        digits.slice(6, 8) +
        "/" +
        digits.slice(8, 9);
    }
    setNrc(digits);
    const nrcPattern = /^\d{6}\/\d{2}\/\d{1}$/;
    setNrcError(nrcPattern.test(digits) || digits === "" ? "" : "Invalid NRC");
  };

  const handleNameChange = (text) => {
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setName(filtered);
  };

  const isFormValid = () => {
    const nameValid = name && name.trim().length > 3;
    const idValid =
      idType === "nrc" ? nrc && !nrcError : passport && passport.trim() !== "";
    const dobValid = dob && dob.trim() !== "";
    const genderValid = gender && gender.trim() !== "";
    return nameValid && idValid && dobValid && genderValid;
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={styles.page}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={1} total={5} />
          <Text style={styles.header}>About You</Text>
          <Text style={styles.sub}>
            Let's set up your profile so applying for hostels is quick and easy.
          </Text>

          <Text style={styles.fieldLabel}>Upload Profile Picture</Text>
          <View style={styles.uploadBox}>
            <TouchableOpacity style={styles.cloudBtn} onPress={pickImage}>
              <Image
                source={require("../../../assets/cloud-upload.png")}
                style={styles.cloudIcon}
                resizeMode="contain"
              />
              <Text style={styles.uploadText}>Tap to Upload Photo</Text>
            </TouchableOpacity>
            <Text style={{ color: colors.textMuted, marginVertical: 6 }}>
              or
            </Text>
            <TouchableOpacity style={styles.takeBtn} onPress={takePicture}>
              <Text style={styles.takeBtnText}>Take Picture</Text>
            </TouchableOpacity>
            {profileImage && (
              <View style={styles.imageContainer}>
                <Image
                  source={{ uri: profileImage }}
                  style={styles.profilePreview}
                />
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
            style={[
              styles.input,
              name &&
                name.trim().length > 0 &&
                name.trim().length <= 3 && { borderColor: "#ef4444" },
            ]}
            placeholder="Full Name"
            placeholderTextColor={colors.placeholder}
            value={name}
            onChangeText={handleNameChange}
          />
          {name && name.trim().length > 0 && name.trim().length <= 3 ? (
            <Text style={styles.errorText}>
              Full name must be at least 4 letters.
            </Text>
          ) : null}

          <Text style={styles.fieldLabel}>ID Type</Text>
          <View style={styles.row}>
            <TouchableOpacity
              style={[
                styles.idTypeButton,
                idType === "nrc" && {
                  backgroundColor: colors.primary + "20",
                  borderColor: colors.primary,
                },
                { borderColor: colors.border },
              ]}
              onPress={() => {
                setIdType("nrc");
                setPassport("");
              }}
            >
              <Text
                style={[
                  styles.idTypeText,
                  {
                    color: idType === "nrc" ? colors.primary : colors.textDark,
                  },
                ]}
              >
                NRC
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.idTypeButton,
                idType === "passport" && {
                  backgroundColor: colors.primary + "20",
                  borderColor: colors.primary,
                },
                { borderColor: colors.border },
              ]}
              onPress={() => {
                setIdType("passport");
                setNrc("");
                setNrcError("");
              }}
            >
              <Text
                style={[
                  styles.idTypeText,
                  {
                    color:
                      idType === "passport" ? colors.primary : colors.textDark,
                  },
                ]}
              >
                Passport
              </Text>
            </TouchableOpacity>
          </View>

          {idType === "nrc" ? (
            <>
              <Text style={styles.fieldLabel}>NRC Number</Text>
              <TextInput
                style={[styles.input, nrcError && { borderColor: "#ef4444" }]}
                placeholder="e.g. 123456/78/9"
                placeholderTextColor={colors.placeholder}
                value={nrc}
                onChangeText={handleNrcChange}
                keyboardType="numeric"
              />
              {nrcError ? (
                <Text style={styles.errorText}>{nrcError}</Text>
              ) : null}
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

          {/* ✅ UPDATED DATE OF BIRTH */}
          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.fieldLabel}>Date of Birth</Text>
              <DatePickerField
                value={dob}
                onChange={(formatted) => setDob(formatted)}
                outputFormat="MM/DD/YYYY"
                placeholder="mm/dd/yyyy"
                maximumDate={new Date()}
                accessibilityLabel="Date of Birth"
                style={{ backgroundColor: colors.inputBackground, borderRadius: 6 }}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Gender</Text>
              <TouchableOpacity
                style={[styles.smallInput, styles.inputWithIcon]}
                onPress={() => setShowGenderDropdown((prev) => !prev)}
                activeOpacity={0.8}
              >
                <Text
                  style={{
                    color: gender ? colors.textDark : colors.textMuted,
                  }}
                >
                  {gender
                    ? gender.charAt(0).toUpperCase() + gender.slice(1)
                    : "Select Gender"}
                </Text>
                <MaterialIcons
                  name="arrow-drop-down"
                  size={26}
                  color={colors.textMuted}
                />
              </TouchableOpacity>

              {showGenderDropdown && (
                <View
                  style={[
                    styles.dropdown,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <TouchableOpacity
                    onPress={() => {
                      setGender("male");
                      setShowGenderDropdown(false);
                    }}
                  >
                    <Text
                      style={[styles.dropdownItem, { color: colors.textDark }]}
                    >
                      Male
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setGender("female");
                      setShowGenderDropdown(false);
                    }}
                  >
                    <Text
                      style={[styles.dropdownItem, { color: colors.textDark }]}
                    >
                      Female
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={[
              styles.next,
              {
                backgroundColor: isFormValid() ? colors.primary : colors.border,
                opacity: isFormValid() ? 1 : 0.6,
              },
            ]}
            onPress={() => {
              if (!isFormValid()) return;
              updateDraft({
                name,
                nrc: idType === "nrc" ? nrc : "",
                passport: idType === "passport" ? passport : "",
                idType,
                dob,
                gender,
                profile_picture: profileImage,
              });
              if (params.fromReview === "true") {
                router.replace({
                  pathname: "/Onboarding/Tenant/Tenantonboarding5",

                });
              } else {
                router.push({
                  pathname: "/Onboarding/Tenant/Tenantonboarding2",

                });
              }
            }}
            disabled={!isFormValid()}
          >
            <Text style={styles.nextText}>
              {params.fromReview === "true"
                ? "Save & Return to Review"
                : "Next"}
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
    uploadBox: {
      backgroundColor: colors.card,
      borderRadius: 8,
      padding: 18,
      alignItems: "center",
      marginBottom: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cloudBtn: { alignItems: "center", marginBottom: 4 },
    cloudIcon: {
      width: 36,
      height: 36,
      marginBottom: 6,
      tintColor: colors.textMuted,
    },
    uploadText: { color: colors.textMuted, fontSize: 13, marginBottom: 2 },
    takeBtn: {
      backgroundColor: colors.primary,
      borderRadius: 6,
      paddingVertical: 8,
      paddingHorizontal: 24,
      marginTop: 2,
    },
    takeBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
    imageContainer: {
      position: "relative",
      alignItems: "center",
      justifyContent: "center",
      marginTop: 16,
    },
    profilePreview: {
      width: 60,
      height: 60,
      borderRadius: 30,
      borderWidth: 2,
      borderColor: colors.primary,
    },
    cancelButton: {
      position: "absolute",
      top: -8,
      right: -8,
      backgroundColor: "#265a96ff",
      borderRadius: 20,
      width: 32,
      height: 32,
      justifyContent: "center",
      alignItems: "center",
    },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      padding: 12,
      fontSize: 14,
      backgroundColor: colors.inputBackground,
      color: colors.textDark,
      marginBottom: 6,
    },
    row: { flexDirection: "row", marginBottom: 12 },
    smallInput: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 6,
      padding: 12,
      fontSize: 14,
      backgroundColor: colors.inputBackground,
      minHeight: 48,
      position: "relative",
    },
    inputWithIcon: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    dropdown: {
      position: "absolute",
      top: 68,
      left: 0,
      right: 0,
      borderWidth: 1,
      borderRadius: 6,
      zIndex: 10,
      elevation: 3,
    },
    dropdownItem: { padding: 15, fontSize: 14 },
    idTypeButton: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 6,
      padding: 12,
      alignItems: "center",
      marginHorizontal: 4,
    },
    idTypeText: { fontSize: 14, fontWeight: "600" },
    next: {
      paddingVertical: 14,
      borderRadius: 8,
      alignItems: "center",
      marginTop: 18,
      marginBottom: 30,
    },
    nextText: { color: "#fff", fontWeight: "700" },
    errorText: {
      color: "red",
      fontSize: 12,
      marginLeft: 4,
      marginTop: -4,
      marginBottom: 6,
    },
  });
}
