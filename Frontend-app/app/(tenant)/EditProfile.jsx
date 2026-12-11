/*
Overview:
- Tenant screen for updating profile information.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles UI and actions to edit tenant details; routed via Expo Router.
*/

// app/(tenant)/EditProfile.jsx
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { useTheme } from "../../contexts/ThemeContext";
import DatePickerField from "../../components/DatePickerField";
import { getProfile, loadPrivateImage, updateProfile } from "../../services/api";

export default function EditProfile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileData, setProfileData] = useState(null);
  
  // Profile Picture
  const [profilePicture, setProfilePicture] = useState(null);
  const [profilePictureUri, setProfilePictureUri] = useState(null);
  const [pictureRemoved, setPictureRemoved] = useState(false);
  const [fullScreenImageVisible, setFullScreenImageVisible] = useState(false);
  
  // Student ID image
  const [studentIdAsset, setStudentIdAsset] = useState(null);
  const [studentIdUri, setStudentIdUri] = useState(null);
  const [studentIdRemoved, setStudentIdRemoved] = useState(false);
  const [fullScreenStudentIdVisible, setFullScreenStudentIdVisible] = useState(false);
  
  // Form fields with validation
  const [name, setName] = useState("");
  const [nrcNumber, setNrcNumber] = useState("");
  const [passportNumber, setPassportNumber] = useState("");
  const [idType, setIdType] = useState("nrc"); // "nrc" or "passport"
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [university, setUniversity] = useState("");
  const [program, setProgram] = useState("");
  
  // Validation states
  const [showGenderDropdown, setShowGenderDropdown] = useState(false);
  const [nrcError, setNrcError] = useState("");

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const res = await getProfile();
      const data = res.data;
      setProfileData(data);
      
      // Set all fields from API response
      setProfilePictureUri(data.profile_picture || null);
      setStudentIdUri(await loadPrivateImage(data.studentid).catch(() => null));
      
      // Determine ID type based on what data exists
      if (data.nrc_number) {
        setIdType("nrc");
        setNrcNumber(data.nrc_number || "");
        setPassportNumber("");
      } else if (data.passport_number) {
        setIdType("passport");
        setPassportNumber(data.passport_number || "");
        setNrcNumber("");
      }
      
      setName(data.name || "");
      setDob(data.dob || "");
      setGender(data.gender || "");
      setEmail(data.email || "");
      setPhone(data.phone || "");
      setAddress(data.address || "");
      setEmergencyName(data.emergency_contact_name || data.emergencyName || "");
      setEmergencyPhone(data.emergency_contact_phone || data.emergencyCont || "");
      setUniversity(data.university || "");
      setProgram(data.study_program || data.program || "");
    } catch (err) {
      console.error("Error fetching profile:", err);
      Alert.alert("Error", "Failed to load profile data");
    } finally {
      setLoading(false);
    }
  };

  // Image picking functions (same as onboarding)
  const pickImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (!permissionResult.granted) {
        Alert.alert("Permission Required", "Please allow access to your photo library");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setProfilePictureUri(result.assets[0].uri);
        setProfilePicture(result.assets[0]);
        setPictureRemoved(false);
      }
    } catch (err) {
      console.error("Error picking image:", err);
      Alert.alert("Error", "Failed to select image");
    }
  };

  const takePhoto = async () => {
    try {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      
      if (!permissionResult.granted) {
        Alert.alert("Permission Required", "Please allow access to your camera");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setProfilePictureUri(result.assets[0].uri);
        setProfilePicture(result.assets[0]);
        setPictureRemoved(false);
      }
    } catch (err) {
      console.error("Error taking photo:", err);
      Alert.alert("Error", "Failed to take photo");
    }
  };

  // Student ID handlers (same as onboarding)
  const pickStudentId = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert("Permission Required", "Please allow access to your photo library");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        setStudentIdUri(result.assets[0].uri);
        setStudentIdAsset(result.assets[0]);
        setStudentIdRemoved(false);
      }
    } catch (err) {
      console.error("Error selecting student ID:", err);
      Alert.alert("Error", "Failed to select student ID image");
    }
  };

  const takeStudentIdPhoto = async () => {
    try {
      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert("Permission Required", "Please allow access to your camera");
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        setStudentIdUri(result.assets[0].uri);
        setStudentIdAsset(result.assets[0]);
        setStudentIdRemoved(false);
      }
    } catch (err) {
      console.error("Error taking student ID photo:", err);
      Alert.alert("Error", "Failed to take student ID photo");
    }
  };

  const removePicture = () => {
    Alert.alert(
      "Remove Profile Picture",
      "Are you sure you want to remove your profile picture?",
      [
        { text: "Cancel", onPress: () => {} },
        {
          text: "Remove",
          onPress: () => {
            setProfilePictureUri(null);
            setProfilePicture(null);
            setPictureRemoved(true);
          },
          style: "destructive",
        },
      ]
    );
  };

  // Validation functions from onboarding
  const handleNrcChange = (text) => {
    let digits = text.replace(/\D/g, "");
    if (digits.length > 6 && digits.length <= 8) {
      digits = digits.slice(0, 6) + "/" + digits.slice(6);
    } else if (digits.length > 8) {
      digits = digits.slice(0, 6) + "/" + digits.slice(6, 8) + "/" + digits.slice(8, 9);
    }
    setNrcNumber(digits);
    const nrcPattern = /^\d{6}\/\d{2}\/\d{1}$/;
    setNrcError(nrcPattern.test(digits) || digits === "" ? "" : "Invalid NRC");
  };

  const handleNameChange = (text) => {
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setName(filtered);
  };

  const handlePhoneChange = (text) => {
    const digits = text.replace(/\D/g, "").slice(0, 10);
    setPhone(digits);
  };

  const handleEmergencyPhoneChange = (text) => {
    const digits = text.replace(/\D/g, "").slice(0, 10);
    setEmergencyPhone(digits);
  };

  const handleEmergencyNameChange = (text) => {
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setEmergencyName(filtered);
  };

  const handleInstitutionChange = (text) => {
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setUniversity(filtered);
  };

  const handleProgramChange = (text) => {
    const filtered = text.replace(/[^A-Za-z\s]/g, "");
    setProgram(filtered);
  };
  const validateForm = async () => {
    let isValid = true;

    // Basic required fields
    if (!name || name.trim().length <= 3) {
      Alert.alert("Validation Error", "Full name must be at least 4 letters");
      return false;
    }

    // ID validation
    if (idType === "nrc") {
      const nrcPattern = /^\d{6}\/\d{2}\/\d{1}$/;
      if (nrcNumber && !nrcPattern.test(nrcNumber)) {
        Alert.alert("Validation Error", "Invalid NRC format (e.g., 123456/78/9)");
        return false;
      }
    } else if (idType === "passport") {
      if (passportNumber && passportNumber.trim() === "") {
        Alert.alert("Validation Error", "Please enter a passport number or switch to NRC");
        return false;
      }
    }

    // Email validation
    if (email && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      Alert.alert("Validation Error", "Please enter a valid email address");
      return false;
    }

    // Phone validation
    if (phone && phone.length !== 10) {
      Alert.alert("Validation Error", "Phone number must be 10 digits");
      return false;
    }

    // Emergency contact validation
    if (emergencyPhone && emergencyPhone.length !== 10) {
      Alert.alert("Validation Error", "Emergency phone must be 10 digits");
      return false;
    }

    return true;
  };

  const handleSave = async () => {
  try {
    // Validate form
    const isValid = await validateForm();
    if (!isValid) return;

    setSaving(true);

    const formData = new FormData();
    
    // Add all text fields
    if (name) formData.append("name", name);
    if (dob !== (profileData?.dob || "")) formData.append("dob", dob);
    if (gender) formData.append("gender", gender);
    if (email.trim() && email.trim() !== profileData?.email) {
      formData.append("email", email.trim());
      formData.append("current_password", currentPassword);
    }
    if (phone) formData.append("phone", phone);
    if (address) formData.append("address", address);
    if (emergencyName) {
      formData.append("emergencyName", emergencyName);
      formData.append("emergency_contact_name", emergencyName);
    }
    if (emergencyPhone) {
      formData.append("emergencyCont", emergencyPhone);
      formData.append("emergency_contact_phone", emergencyPhone);
    }
    if (university) formData.append("university", university);
    if (program) {
      formData.append("study_program", program);
      formData.append("program", program);
    }
    
    // Add ID based on type
    if (!profileData?.nrc_number && idType === "nrc" && nrcNumber) {
      formData.append("nrc_number", nrcNumber);
      formData.append("passport_number", "");
    } else if (idType === "passport" && passportNumber) {
      formData.append("passport_number", passportNumber);
    }

    // Handle profile picture
    if (pictureRemoved) {
      // Explicitly mark for removal
      formData.append("profile_picture_delete", "true");
    } else if (profilePicture) {
      // New image selected - append the file asset directly
      formData.append("profile_picture", {
        uri: profilePicture.uri,
        type: "image/jpeg",
        name: profilePicture.uri.split("/").pop() || "profile.jpg",
      });
    }
    // If neither pictureRemoved nor profilePicture, existing image is preserved (not appended)

    // Handle student ID image
    if (studentIdRemoved) {
      // Explicitly mark for removal
      formData.append("studentid_delete", "true");
    } else if (studentIdAsset) {
      // New image selected - append the file asset directly
      formData.append("studentid", {
        uri: studentIdAsset.uri,
        type: "image/jpeg",
        name: studentIdAsset.uri.split("/").pop() || "studentid.jpg",
      });
    }
    // If neither studentIdRemoved nor studentIdAsset, existing image is preserved (not appended)

    // Debug: Log FormData contents
    console.log("FormData entries:");
    for (let [key, value] of formData.entries()) {
      console.log(key, value);
    }

    await updateProfile(formData);
    Alert.alert("Success", "Profile updated successfully", [
      { text: "OK", onPress: () => router.back() }
    ]);
  } catch (err) {
    let msg = "Failed to update profile. Please try again.";
    const data = err?.response?.data;
    if (data && typeof data === 'object') {
      const firstKey = Object.keys(data)[0];
      const firstVal = data[firstKey];
      if (Array.isArray(firstVal) && firstVal.length) {
        msg = `${firstKey}: ${firstVal[0]}`;
      } else if (typeof firstVal === 'string') {
        msg = `${firstKey}: ${firstVal}`;
      }
    } else if (typeof data === 'string') {
      msg = data;
    }
    Alert.alert("Update Failed", msg);
  } finally {
    setSaving(false);
  }
};

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading profile...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      style={{ flex: 1 }} 
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom, paddingHorizontal: 20 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={[styles.header, { backgroundColor: colors.background }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Edit Profile</Text>
          <View style={{ width: 44 }} />
        </View>

        {/* Profile Picture Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Profile Picture</Text>
          <View style={styles.profilePictureContainer}>
            <View style={[styles.avatarContainer, { backgroundColor: colors.primary }]}>
              {profilePictureUri ? (
                <TouchableOpacity
                  style={styles.profileImageTouchable}
                  onPress={() => setFullScreenImageVisible(true)}
                >
                  <Image source={{ uri: profilePictureUri }} style={styles.profileImage} />
                </TouchableOpacity>
              ) : (
                <Text style={styles.avatarInitial}>
                  {(name || "U").charAt(0).toUpperCase()}
                </Text>
              )}
            </View>

            {/* Action Buttons */}
            <View style={styles.actionButtonsCompact}>
              <TouchableOpacity
                style={[styles.compactButton, { backgroundColor: colors.primary }]}
                onPress={takePhoto}
                activeOpacity={0.7}
              >
                <Ionicons name="camera" size={20} color="#fff" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.compactButton, { backgroundColor: colors.primary }]}
                onPress={pickImage}
                activeOpacity={0.7}
              >
                <Ionicons name="image" size={20} color="#fff" />
              </TouchableOpacity>

              {profilePictureUri && (
                <TouchableOpacity
                  style={[styles.compactButton, { backgroundColor: "#ef4444" }]}
                  onPress={removePicture}
                  activeOpacity={0.7}
                >
                  <Ionicons name="trash" size={20} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Personal Information */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Personal Information</Text>
          
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Full Name</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="person-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={name}
                onChangeText={handleNameChange}
                placeholder="Enter your full name"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            {name && name.trim().length > 0 && name.trim().length <= 3 && (
              <Text style={styles.errorText}>Full name must be at least 4 letters.</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>ID Type</Text>
            <View style={styles.row}>
              <TouchableOpacity
                style={[
                  styles.idTypeButton,
                  idType === "nrc" && { backgroundColor: colors.primary + "20", borderColor: colors.primary },
                  { borderColor: colors.border },
                ]}
                onPress={() => {
                  setIdType("nrc");
                  setPassportNumber("");
                }}
                disabled={Boolean(profileData?.nrc_number)}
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
                  setNrcNumber("");
                  setNrcError("");
                }}
                disabled={Boolean(profileData?.nrc_number)}
              >
                <Text style={[styles.idTypeText, { color: idType === "passport" ? colors.primary : colors.textDark }]}>
                  Passport
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {idType === "nrc" ? (
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>NRC Number</Text>
              <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="id-card-outline" size={20} color={colors.textMuted} />
                <TextInput
                  style={[styles.input, { color: colors.textDark }]}
                  value={nrcNumber}
                  editable={!profileData?.nrc_number}
                  onChangeText={handleNrcChange}
                  placeholder="e.g. 123456/78/9"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                />
              </View>
              {profileData?.nrc_number ? (
                <Text style={{ color: colors.textMuted }}>Contact support to correct your NRC number.</Text>
              ) : nrcError ? <Text style={styles.errorText}>{nrcError}</Text> : null}
            </View>
          ) : (
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Passport Number</Text>
              <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="document-text-outline" size={20} color={colors.textMuted} />
                <TextInput
                  style={[styles.input, { color: colors.textDark }]}
                  value={passportNumber}
                  onChangeText={setPassportNumber}
                  placeholder="Enter passport number"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                />
              </View>
            </View>
          )}

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textDark }]}>Date of Birth</Text>
                <DatePickerField
                  value={dob}
                  onChange={(formatted) => setDob(formatted)}
                  outputFormat="YYYY-MM-DD"
                  placeholder="yyyy-mm-dd"
                  maximumDate={new Date()}
                  accessibilityLabel="Date of Birth"
                />
              </View>
            </View>

            <View style={{ flex: 1 }}>
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textDark }]}>Gender</Text>
                <TouchableOpacity 
                  style={[styles.genderSelect, { backgroundColor: colors.card, borderColor: colors.border }]}
                  onPress={() => setShowGenderDropdown((prev) => !prev)}
                  activeOpacity={0.8}
                >
                  <Text style={{ color: gender ? colors.textDark : colors.textMuted }}>
                    {gender ? gender.charAt(0).toUpperCase() + gender.slice(1) : "Select Gender"}
                  </Text>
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
            </View>
          </View>
        </View>

        {/* Contact Details */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Contact Details</Text>
          
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Email Address</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="mail-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={email}
                onChangeText={setEmail}
                placeholder="Enter your email"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>

          {profileData && email.trim() !== profileData.email ? (
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Current password</Text>
              <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} />
                <TextInput
                  accessibilityLabel="Current password"
                  autoComplete="current-password"
                  style={[styles.input, { color: colors.textDark }]}
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  secureTextEntry
                />
              </View>
            </View>
          ) : null}

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Phone Number</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="call-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={phone}
                onChangeText={handlePhoneChange}
                placeholder="Enter your phone number"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
              />
            </View>
            {phone && phone.length !== 10 && (
              <Text style={styles.errorText}>Phone number must be 10 digits.</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Residential Address</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="home-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={address}
                onChangeText={setAddress}
                placeholder="e.g. Plot 123, Lake Road"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Emergency Contact Name</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="person-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={emergencyName}
                onChangeText={handleEmergencyNameChange}
                placeholder="Enter emergency contact name"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Emergency Contact Phone</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="call-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={emergencyPhone}
                onChangeText={handleEmergencyPhoneChange}
                placeholder="Enter emergency contact phone"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
              />
            </View>
            {emergencyPhone && emergencyPhone.length !== 10 && (
              <Text style={styles.errorText}>Emergency phone must be 10 digits.</Text>
            )}
          </View>
        </View>

        {/* Student Details */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Student Details</Text>
          
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>University/Institution</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="school-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={university}
                onChangeText={handleInstitutionChange}
                placeholder="e.g. The University of Zambia"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Program of Study</Text>
            <View style={[styles.inputContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="school-outline" size={20} color={colors.textMuted} />
              <TextInput
                style={[styles.input, { color: colors.textDark }]}
                value={program}
                onChangeText={handleProgramChange}
                placeholder="e.g. Bsc. in Computer Science"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          {/* Student ID Image */}
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textDark }]}>Student ID Image</Text>
            <View style={{ alignItems: "center", marginBottom: 12 }}>
              <View style={[styles.studentIdContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {studentIdUri ? (
                  <TouchableOpacity 
                    style={styles.studentIdTouchable}
                    onPress={() => setFullScreenStudentIdVisible(true)}
                  >
                    <Image source={{ uri: studentIdUri }} style={styles.studentIdImage} />
                  </TouchableOpacity>
                ) : (
                  <View style={styles.noStudentId}>
                    <Ionicons name="image-outline" size={32} color={colors.textMuted} />
                    <Text style={{ color: colors.textMuted, marginTop: 6 }}>No student ID uploaded</Text>
                  </View>
                )}
              </View>
              <View style={styles.actionButtonsCompact}>
                <TouchableOpacity style={[styles.compactButton, { backgroundColor: colors.primary }]} onPress={takeStudentIdPhoto} activeOpacity={0.7}>
                  <Ionicons name="camera" size={20} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity style={[styles.compactButton, { backgroundColor: colors.primary }]} onPress={pickStudentId} activeOpacity={0.7}>
                  <Ionicons name="image" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* Save Button */}
        <TouchableOpacity
          style={[styles.saveButton, { backgroundColor: colors.primary }]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
              <Text style={styles.saveButtonText}>Save Changes</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Full-Screen Image Viewer Modals */}
      <Modal
        visible={fullScreenImageVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullScreenImageVisible(false)}
      >
        <View style={styles.fullScreenImageContainer}>
          <TouchableOpacity
            style={styles.fullScreenCloseButton}
            onPress={() => setFullScreenImageVisible(false)}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {profilePictureUri && (
            <Image
              source={{ uri: profilePictureUri }}
              style={styles.fullScreenImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      <Modal
        visible={fullScreenStudentIdVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullScreenStudentIdVisible(false)}
      >
        <View style={styles.fullScreenImageContainer}>
          <TouchableOpacity
            style={styles.fullScreenCloseButton}
            onPress={() => setFullScreenStudentIdVisible(false)}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {studentIdUri && (
            <Image source={{ uri: studentIdUri }} style={styles.fullScreenImage} resizeMode="contain" />
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: "500",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    right: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 16,
  },
  profilePictureContainer: {
    alignItems: "center",
    paddingVertical: 20,
  },
  avatarContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  profileImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  profileImageTouchable: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: "center",
    alignItems: "center",
  },
  actionButtonsCompact: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
    justifyContent: "center",
  },
  compactButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  fullScreenImageContainer: {
    flex: 1,
    backgroundColor: "#000",
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreenImage: {
    width: "100%",
    height: "100%",
  },
  fullScreenCloseButton: {
    position: "absolute",
    top: 40,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: {
    fontSize: 40,
    fontWeight: "700",
    color: "#fff",
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    gap: 12,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  idTypeButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  idTypeText: {
    fontSize: 14,
    fontWeight: "600",
  },
  dateInput: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
  },
  genderSelect: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
  },
  dropdown: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: 8,
    zIndex: 10,
    elevation: 3,
    marginTop: 4,
  },
  dropdownItem: {
    padding: 12,
    fontSize: 14,
  },
  studentIdContainer: {
    width: 200,
    height: 120,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
  },
  studentIdTouchable: {
    width: 200,
    height: 120,
    borderRadius: 12,
  },
  studentIdImage: {
    width: 200,
    height: 120,
    borderRadius: 12,
  },
  noStudentId: {
    alignItems: "center",
  },
  errorText: {
    color: "#ef4444",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 4,
  },
  helpText: {
    color: "#10b981",
    fontSize: 12,
    marginLeft: 4,
    marginTop: 4,
  },
  actionButtonsCompact: {
    flexDirection: "row",
    gap: 10,
    marginTop: 20,
    justifyContent: "center",
  },
  compactButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  saveButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 16,
    gap: 8,
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    marginBottom: 40,
  },
  saveButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
});