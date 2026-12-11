// app/(super_admin)/EditHostel.jsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator
} from "react-native";
import CaretakerAccess from "../../components/CaretakerAccess";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { useTheme } from "../../contexts/ThemeContext";
import HostelPinField from "../../components/HostelPinField";
import { readHostelPin } from "../../lib/hostelCoordinates";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getHostelBlock, updateHostelBlock, deleteHostelBlock } from "../../lib/api";
import { showAlert, showConfirm } from "../../lib/dialogs";

const GENDER_OPTIONS = ["Male", "Female", "Co-boarding"];
const GENDER_MAPPING = {
  "Male": "male",
  "Female": "female",
  "Co-boarding": "co",
};
const REVERSE_GENDER_MAPPING = {
  "male": "Male",
  "female": "Female",
  "co": "Co-boarding",
};

// FIX: SectionCard moved OUTSIDE the main component to prevent re-rendering issues
const SectionCard = ({ title, icon, children, colors }) => (
  <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
    <View style={styles.cardHeader}>
      <View style={[styles.iconBox, { backgroundColor: colors.primary + '15' }]}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={[styles.cardTitle, { color: colors.textDark }]}>{title}</Text>
    </View>
    {children}
  </View>
);

export default function EditHostel() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  
  // --- State Management ---
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [occupiedBedspaces, setOccupiedBedspaces] = useState(0);
  const [genderDropdownOpen, setGenderDropdownOpen] = useState(false);
  const [coordinates, setCoordinates] = useState({ latitude: "", longitude: "" });

  // Basic Info
  const [formData, setFormData] = useState({
    name: "",
    location: "",
    bedspace_price: "",
    room_count: "",
    total_bedspaces: "",
    gender_policy: "",
    caretaker_name: "",
    caretaker_phone: "",
    hostel_features: "",
  });

  // Dynamic Lists & Media
  const [hostel_images, setHostelImages] = useState([]);
  const [hostel_features_tags, setHostelFeaturesTags] = useState([]);
  const [currentTag, setCurrentTag] = useState("");
  const [proof_of_ownership, setProofOfOwnership] = useState([]);
  const [rules, setRules] = useState([""]); 
  const [hostel_terms, setHostelTerms] = useState([""]); 

  // Load hostel data on mount
  useEffect(() => {
    async function fetchHostelData() {
      if (!id) {
        Alert.alert("Error", "Hostel ID is missing");
        router.back();
        return;
      }

      try {
        setLoading(true);
        const blockId = parseInt(id, 10);
        const res = await getHostelBlock(blockId);
        const data = res?.data;

        if (data) {
          const total = Number(data.total_bedspaces || 0);
          const avail = Number(data.available_bedspaces || 0);
          setOccupiedBedspaces(data.occupied_bedspaces ?? Math.max(0, total - avail));
          setCoordinates({ latitude: String(data.latitude ?? ""), longitude: String(data.longitude ?? "") });
          setFormData({
            name: data.name || "",
            location: data.location || "",
            bedspace_price: String(data.bedspace_price || ""),
            room_count: String(data.room_count || ""),
            total_bedspaces: String(data.total_bedspaces || ""),
            gender_policy: REVERSE_GENDER_MAPPING[data.gender_policy] || "",
            caretaker_name: data.caretaker_name || "",
            caretaker_phone: data.caretaker_phone || "",
            hostel_features: data.hostel_features || "",
          });

          setHostelImages(Array.isArray(data.hostel_images) ? data.hostel_images : []);
          setHostelFeaturesTags(Array.isArray(data.hostel_feature_tags) ? data.hostel_feature_tags : []);
          
          // Parse rules - could be array or string
          if (Array.isArray(data.rules) && data.rules.length > 0) {
            setRules(data.rules);
          } else if (typeof data.rules === 'string' && data.rules.trim()) {
            try {
              const parsed = JSON.parse(data.rules);
              setRules(Array.isArray(parsed) ? parsed : [data.rules]);
            } catch {
              setRules(data.rules ? [data.rules] : [""]);
            }
          }

          // Parse terms - could be array or string
          if (Array.isArray(data.hostel_terms) && data.hostel_terms.length > 0) {
            setHostelTerms(data.hostel_terms);
          } else if (typeof data.hostel_terms === 'string' && data.hostel_terms.trim()) {
            try {
              const parsed = JSON.parse(data.hostel_terms);
              setHostelTerms(Array.isArray(parsed) ? parsed : [data.hostel_terms]);
            } catch {
              setHostelTerms(data.hostel_terms ? [data.hostel_terms] : [""]);
            }
          }
        }
      } catch (error) {
        Alert.alert("Error", "Failed to load hostel details");
        router.back();
      } finally {
        setLoading(false);
      }
    }

    fetchHostelData();
  }, [id]);

  // --- Handlers ---

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handlePhoneChange = (text) => {
    // Only allow digits and limit to 10
    const digits = text.replace(/\D/g, '').slice(0, 10);
    handleInputChange('caretaker_phone', digits);
  };

  const pickImage = async () => {
    if (hostel_images.length >= 6) return Alert.alert("Limit Reached", "Max 6 images allowed.");
    
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });

    if (!result.canceled) {
      setHostelImages([...hostel_images, result.assets[0].uri]);
    }
  };

  const pickDocument = async () => {
    if (proof_of_ownership.length >= 3) return Alert.alert("Limit Reached", "Max 3 documents allowed.");

    try {
      let result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets) {
        setProofOfOwnership([...proof_of_ownership, result.assets[0]]);
      }
    } catch (err) {
      console.log("Doc picker error", err);
    }
  };

  const addTag = () => {
    if (currentTag.trim()) {
      if (!hostel_features_tags.includes(currentTag.trim())) {
        setHostelFeaturesTags([...hostel_features_tags, currentTag.trim()]);
      }
      setCurrentTag("");
    }
  };

  const updateListItem = (setter, list, index, text) => {
    const newList = [...list];
    newList[index] = text;
    setter(newList);
  };

  const addListItem = (setter, list) => setter([...list, ""]);
  
  const removeListItem = (setter, list, index) => {
    if (list.length > 1) {
      const newList = list.filter((_, i) => i !== index);
      setter(newList);
    }
  };

  const handleSubmit = async () => {
    if (!formData.name || !formData.location || !formData.room_count || !formData.total_bedspaces || !formData.bedspace_price) {
      return showAlert("Missing Info", "Please fill in all required fields.");
    }

    const totalBedsNum = parseInt(formData.total_bedspaces, 10);
    if (Number.isNaN(totalBedsNum) || totalBedsNum < occupiedBedspaces) {
      return showAlert(
        "Capacity Conflict",
        `Total bedspaces (${formData.total_bedspaces}) cannot be less than currently occupied bedspaces (${occupiedBedspaces}).`
      );
    }

    const locationPin = readHostelPin(coordinates.latitude, coordinates.longitude);
    if (locationPin.error) {
      showAlert("Check map pin", locationPin.error);
      return;
    }

    setSaving(true);
    try {
      const blockId = parseInt(id, 10);
      
      const payload = {
        name: formData.name.trim(),
        location: formData.location.trim(),
        latitude: locationPin.pin?.latitude ?? null,
        longitude: locationPin.pin?.longitude ?? null,
        room_count: parseInt(formData.room_count, 10),
        total_bedspaces: totalBedsNum,
        bedspace_price: parseFloat(formData.bedspace_price),
        gender_policy: formData.gender_policy ? GENDER_MAPPING[formData.gender_policy] : "co",
        hostel_features: formData.hostel_features,
        caretaker_name: formData.caretaker_name,
        caretaker_phone: formData.caretaker_phone,
        hostel_feature_tags: hostel_features_tags,
      };
      
      const filteredRules = rules.filter(r => r.trim() !== "");
      payload.rules = filteredRules.length > 0 ? JSON.stringify(filteredRules) : "";
      
      const filteredTerms = hostel_terms.filter(t => t.trim() !== "");
      payload.hostel_terms = filteredTerms.length > 0 ? JSON.stringify(filteredTerms) : "";

      if (hostel_images.length > 0) {
        payload.hostel_images = hostel_images;
      }

      await updateHostelBlock(blockId, payload);
      
      setSaving(false);
      showAlert("Success", "Property details updated successfully!", () => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/(super_admin)/HostelDetails", params: { id } });
      });
    } catch (error) {
      setSaving(false);
      console.error("Hostel update error:", error.response?.data || error.message);
      const data = error.response?.data;
      let errMsg = error.message || "Failed to update hostel.";
      if (data?.detail) errMsg = data.detail;
      else if (data && typeof data === "object") {
        const firstKey = Object.keys(data)[0];
        const firstVal = data[firstKey];
        errMsg = Array.isArray(firstVal) ? `${firstKey}: ${firstVal[0]}` : String(firstVal);
      }
      showAlert("Update Failed", errMsg);
    }
  };

  const handleDeleteProperty = () => {
    if (occupiedBedspaces > 0) {
      showAlert(
        "Cannot Delete Occupied Property",
        `This property has ${occupiedBedspaces} occupied bedspace(s). Resolve active tenancies before deleting.`
      );
      return;
    }

    showConfirm(
      "Delete Property",
      `Are you sure you want to permanently delete "${formData.name || "this property"}"? This cannot be undone.`,
      async () => {
        try {
          setDeleting(true);
          await deleteHostelBlock(parseInt(id, 10));
          showAlert("Deleted", "Property removed successfully.", () =>
            router.replace("/(super_admin)/Hostels")
          );
        } catch (err) {
          showAlert(
            "Delete Blocked",
            err?.response?.data?.detail ||
              "Could not delete this property. Ensure there are no active tenancies."
          );
        } finally {
          setDeleting(false);
        }
      },
      { confirmText: "Delete", cancelText: "Cancel", destructive: true }
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>Management</Text>
            <Text style={[styles.headerTitle, { color: colors.textDark }]}>Edit Hostel</Text>
          </View>
          <TouchableOpacity 
            style={[styles.closeBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.back()}
          >
            <Ionicons name="close" size={24} color={colors.textDark} />
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  return (
    <ResponsiveShell userType="super_admin">
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>Management</Text>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Edit Hostel</Text>
        </View>
        <TouchableOpacity 
          style={[styles.closeBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.back()}
        >
          <Ionicons name="close" size={24} color={colors.textDark} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView 
          contentContainerStyle={styles.scrollContent} 
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          
          {/* Ownership Protection Notice */}
          <View style={[styles.noticeCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            <Text style={[styles.noticeText, { color: colors.textMuted }]}>
              You can edit listing text, photos, amenities, rules, and caretaker details to fix typos. Property ownership records are protected. Currently occupied: {occupiedBedspaces} bedspace(s).
            </Text>
          </View>

          {/* 1. Basic Information */}
          <SectionCard title="Basic Information" icon="business-outline" colors={colors}>
            <Text style={[styles.label, { color: colors.textDark }]}>Hostel Name</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
              placeholder="e.g. University Heights"
              placeholderTextColor={colors.textMuted}
              value={formData.name}
              onChangeText={(t) => handleInputChange('name', t)}
            />

            <Text style={[styles.label, { color: colors.textDark }]}>Location</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
              placeholder="Full physical address"
              placeholderTextColor={colors.textMuted}
              value={formData.location}
              onChangeText={(t) => handleInputChange('location', t)}
              multiline={true}
            />

            <HostelPinField
              latitude={coordinates.latitude}
              longitude={coordinates.longitude}
              onChange={setCoordinates}
            />

            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.label, { color: colors.textDark }]}>Bedspace Price (K)</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                  placeholder="1500"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                  value={formData.bedspace_price}
                  onChangeText={(t) => handleInputChange('bedspace_price', t)}
                />
              </View>
              
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textDark }]}>Room Count</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                  placeholder="5"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textMuted}
                  value={formData.room_count}
                  onChangeText={(t) => handleInputChange('room_count', t)}
                />
              </View>
            </View>

            <Text style={[styles.label, { color: colors.textDark }]}>Total Bedspaces</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
              placeholder="20"
              keyboardType="numeric"
              placeholderTextColor={colors.textMuted}
              value={formData.total_bedspaces}
              onChangeText={(t) => handleInputChange('total_bedspaces', t)}
            />

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.textDark }]}>Gender Policy</Text>
                <TouchableOpacity
                  style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, justifyContent: 'center' }]}
                  onPress={() => setGenderDropdownOpen(!genderDropdownOpen)}
                >
                  <Text style={{ color: formData.gender_policy ? colors.textDark : colors.textMuted }}>
                    {formData.gender_policy || "Select"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {genderDropdownOpen && (
              <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {GENDER_OPTIONS.map((opt) => (
                  <TouchableOpacity 
                    key={opt} 
                    style={styles.dropdownItem}
                    onPress={() => {
                      handleInputChange('gender_policy', opt);
                      setGenderDropdownOpen(false);
                    }}
                  >
                    <Text style={{ color: colors.textDark }}>{opt}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </SectionCard>

          {/* 2. Visuals & Media */}
          <SectionCard title="Visuals" icon="images-outline" colors={colors}>
            <Text style={[styles.helperText, { color: colors.textMuted }]}>
              Manage hostel images. Keep up to 6 images.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.imageScroll}>
              <TouchableOpacity 
                style={[styles.addImageBtn, { borderColor: colors.primary, backgroundColor: colors.primary + '10' }]}
                onPress={pickImage}
              >
                <Ionicons name="add" size={30} color={colors.primary} />
                <Text style={[styles.addMediaText, { color: colors.primary }]}>Add Photo</Text>
              </TouchableOpacity>
              
              {hostel_images.map((uri, index) => (
                <View key={index} style={styles.imageWrapper}>
                  <Image source={{ uri }} style={styles.imageThumbnail} />
                  <TouchableOpacity 
                    style={styles.removeImageBtn}
                    onPress={() => {
                      const newImages = hostel_images.filter((_, i) => i !== index);
                      setHostelImages(newImages);
                    }}
                  >
                    <Ionicons name="close" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </SectionCard>

          {/* 3. Details & Features */}
          <SectionCard title="Details & Features" icon="list-outline" colors={colors}>
             <Text style={[styles.label, { color: colors.textDark }]}>Amenities (Tags)</Text>
             <View style={styles.tagInputWrapper}>
               <TextInput
                  style={[styles.input, { flex: 1, marginBottom: 0, backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                  placeholder="e.g. WiFi, Solar, Security"
                  placeholderTextColor={colors.textMuted}
                  value={currentTag}
                  onChangeText={setCurrentTag}
                  onSubmitEditing={addTag}
               />
               <TouchableOpacity style={[styles.addTagBtn, { backgroundColor: colors.primary }]} onPress={addTag}>
                 <Ionicons name="add" size={24} color="#fff" />
               </TouchableOpacity>
             </View>
             
             <View style={styles.tagsContainer}>
               {hostel_features_tags.map((tag, i) => (
                 <TouchableOpacity key={i} onPress={() => setHostelFeaturesTags(hostel_features_tags.filter(t => t !== tag))}>
                   <View style={[styles.tagPill, { backgroundColor: colors.primary + '15' }]}>
                     <Text style={[styles.tagText, { color: colors.primary }]}>{tag}</Text>
                     <Ionicons name="close" size={14} color={colors.primary} />
                   </View>
                 </TouchableOpacity>
               ))}
             </View>

             <Text style={[styles.label, { color: colors.textDark, marginTop: 15 }]}>Description</Text>
             <TextInput
                style={[styles.input, { height: 80, backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark, textAlignVertical: 'top' }]}
                placeholder="Describe the hostel atmosphere, location benefits, etc."
                placeholderTextColor={colors.textMuted}
                multiline
                value={formData.hostel_features}
                onChangeText={(t) => handleInputChange('hostel_features', t)}
             />

             <Text style={{ color: colors.textMuted, marginBottom: 8 }}>Caretaker contact details</Text>
             <View style={styles.row}>
               <View style={{ flex: 1, marginRight: 10 }}>
                 <Text style={[styles.label, { color: colors.textDark }]}>Caretaker Name</Text>
                 <TextInput
                    style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                    value={formData.caretaker_name}
                    onChangeText={(t) => handleInputChange('caretaker_name', t)}
                 />
               </View>
               <View style={{ flex: 1 }}>
                 <Text style={[styles.label, { color: colors.textDark }]}>Caretaker Phone</Text>
                 <TextInput
                    style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                    keyboardType="phone-pad"
                    placeholder="0971234567"
                    placeholderTextColor={colors.textMuted}
                    value={formData.caretaker_phone}
                    onChangeText={handlePhoneChange}
                    maxLength={10}
                 />
               </View>
             </View>
          </SectionCard>

          {id && <CaretakerAccess key={id} hostelId={id} />}

          {/* 4. Rules & Terms */}
          <SectionCard title="Rules & Policies" icon="document-text-outline" colors={colors}>
            <Text style={[styles.subHeader, { color: colors.textDark }]}>Hostel Rules</Text>
            {rules.map((rule, i) => (
              <View key={i} style={styles.listItemRow}>
                <Text style={[styles.listIndex, { color: colors.textMuted }]}>{i + 1}.</Text>
                <TextInput
                  style={[styles.listInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                  placeholder="Enter rule..."
                  placeholderTextColor={colors.textMuted}
                  value={rule}
                  onChangeText={(t) => updateListItem(setRules, rules, i, t)}
                />
                {rules.length > 1 && (
                  <TouchableOpacity onPress={() => removeListItem(setRules, rules, i)}>
                    <Ionicons name="trash-outline" size={20} color="#ef4444" />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <TouchableOpacity onPress={() => addListItem(setRules, rules)}>
              <Text style={[styles.addLink, { color: colors.primary }]}>+ Add Rule</Text>
            </TouchableOpacity>

            <View style={styles.divider} />

            <Text style={[styles.subHeader, { color: colors.textDark }]}>Terms & Conditions</Text>
            {hostel_terms.map((term, i) => (
              <View key={i} style={styles.listItemRow}>
                <Text style={[styles.listIndex, { color: colors.textMuted }]}>{i + 1}.</Text>
                <TextInput
                  style={[styles.listInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.textDark }]}
                  placeholder="Enter term..."
                  placeholderTextColor={colors.textMuted}
                  value={term}
                  onChangeText={(t) => updateListItem(setHostelTerms, hostel_terms, i, t)}
                />
                 {hostel_terms.length > 1 && (
                  <TouchableOpacity onPress={() => removeListItem(setHostelTerms, hostel_terms, i)}>
                    <Ionicons name="trash-outline" size={20} color="#ef4444" />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <TouchableOpacity onPress={() => addListItem(setHostelTerms, hostel_terms)}>
              <Text style={[styles.addLink, { color: colors.primary }]}>+ Add Term</Text>
            </TouchableOpacity>
          </SectionCard>

          {/* Submit Button */}
          <TouchableOpacity 
            style={[styles.submitBtn, { backgroundColor: colors.primary }]}
            onPress={handleSubmit}
            disabled={saving || deleting}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>Save Changes</Text>
            )}
          </TouchableOpacity>

          {/* Delete Property */}
          <TouchableOpacity
            style={[styles.deleteBtn, { borderColor: "#ef4444", backgroundColor: "#ef444412" }]}
            onPress={handleDeleteProperty}
            disabled={saving || deleting}
          >
            {deleting ? (
              <ActivityIndicator color="#ef4444" />
            ) : (
              <>
                <Ionicons name="trash-outline" size={18} color="#ef4444" />
                <Text style={styles.deleteBtnText}>Delete Property</Text>
              </>
            )}
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>
      </View>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerSubtitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  headerTitle: { fontSize: 28, fontWeight: '800' },
  closeBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  
  scrollContent: { paddingHorizontal: 20, paddingBottom: 50 },
  
  card: {
    padding: 20,
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 20,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 20, gap: 12 },
  iconBox: { width: 36, height: 36, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  cardTitle: { fontSize: 18, fontWeight: '700' },
  
  label: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    marginBottom: 16,
  },
  row: { flexDirection: 'row' },
  
  dropdown: {
    position: 'absolute',
    top: 330,
    right: 0,
    width: '48%',
    borderWidth: 1,
    borderRadius: 12,
    zIndex: 10,
    padding: 5,
  },
  dropdownItem: { padding: 12 },

  // Images
  helperText: { fontSize: 13, marginBottom: 12 },
  imageScroll: { flexDirection: 'row', gap: 10 },
  addImageBtn: {
    width: 80,
    height: 80,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 10,
  },
  addMediaText: { fontSize: 10, fontWeight: '700', marginTop: 4 },
  imageWrapper: { position: 'relative', marginRight: 10, marginTop: 10 },
  imageThumbnail: { width: 100, height: 80, borderRadius: 12 },
  removeImageBtn: { position: 'absolute', top: -8, right: -8, backgroundColor: '#265a96ff', borderRadius: 20, width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },

  // Tags
  tagInputWrapper: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  addTagBtn: { width: 50, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  tagsContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  tagPill: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, gap: 6 },
  tagText: { fontSize: 12, fontWeight: '600' },

  // Lists
  subHeader: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  listItemRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  listIndex: { width: 20, fontSize: 14, fontWeight: '600' },
  listInput: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  addLink: { fontSize: 14, fontWeight: '700', marginTop: 5, marginBottom: 10 },
  divider: { height: 1, backgroundColor: '#eee', marginVertical: 15 },

  submitBtn: {
    paddingVertical: 18,
    borderRadius: 24,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 30,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 }
  },
  submitText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 18 },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 18,
    borderWidth: 1.5,
    marginBottom: 40,
  },
  deleteBtnText: { color: '#ef4444', fontSize: 15, fontWeight: '800' },
});
