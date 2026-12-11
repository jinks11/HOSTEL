// app/(tenant)/DamageReport.jsx
import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  Modal,
  Dimensions,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { useTheme } from "../../contexts/ThemeContext";
import { 
  getProfile,
  getMyDamageReports,
  createDamageReport,
  loadPrivateImage,
 } from "../../services/api";

const { width } = Dimensions.get("window");

const mapApiStatusToUi = (status) => {
  if (status === "in_progress") return "in-progress";
  return status || "pending";
};

const mapReportFromApi = async (r) => ({
  id: String(r.id),
  description: r.description,
  priority: (r.priority || "").toLowerCase(),
  status: mapApiStatusToUi(r.status),
  images: (await Promise.all((r.images || []).map(
    (uri) => loadPrivateImage(uri).catch(() => null),
  ))).filter(Boolean),
  createdAt: r.created_at ? new Date(r.created_at) : new Date(),
  inProgressAt: r.in_progress_at ? new Date(r.in_progress_at) : undefined,
  resolvedAt: r.resolved_at ? new Date(r.resolved_at) : undefined,
  location: r.location || "",
  landlordNotes: r.landlord_note || "",
});

export default function DamageReport() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { category, categoryName, categoryExamples } = useLocalSearchParams();
  
  let colors;
  try {
    colors = useTheme().colors;
  } catch (e) {
    // Fallback to default colors if theme not available
    colors = {
      primary: "#1E88FF",
      primaryDark: "#0F6BE6",
      background: "#FFFFFF",
      textDark: "#111827",
      textMuted: "#6B7280",
      card: "#F8FAFC",
      inputBackground: "#F3F4F6",
      border: "#E5E7EB",
    };
  }

  const [loading, setLoading] = useState(true);
  const [isOccupied, setIsOccupied] = useState(false);
  const [reports, setReports] = useState([]);
  const [reportCategory, setReportCategory] = useState(category || '');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [location, setLocation] = useState('');
  const [images, setImages] = useState([]);
  const [selectedImage, setSelectedImage] = useState(null);
  const [imageModalVisible, setImageModalVisible] = useState(false);

  // Load reports from storage
  useEffect(() => {
    loadReports();
  }, []);

  const [profileData, setProfileData] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadReports = async () => {
    try {
      setLoading(true);
      const profileRes = await getProfile();
      const p = profileRes?.data || {};
      setProfileData(p);

      const occupied = Boolean(p?.hostel);
      setIsOccupied(occupied);

      if (!occupied) {
        setReports([]);
        return;
      }

      const reportRes = await getMyDamageReports();
      const raw = reportRes?.data?.results || reportRes?.data || [];
      setReports(await Promise.all(raw.map(mapReportFromApi)));
    } catch (error) {
      console.error("Failed to load reports:", error);
      Alert.alert("Error", "Failed to load damage reports");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      loadReports();
    }, [])
  );

  const pickImages = async () => {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    
    if (permissionResult.granted === false) {
      Alert.alert('Permission Required', 'Please allow access to your photo library to upload images.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled) {
      const newImages = result.assets.map(asset => asset.uri);
      setImages([...images, ...newImages]);
    }
  };

  const takePhoto = async () => {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    
    if (permissionResult.granted === false) {
      Alert.alert('Permission Required', 'Please allow access to your camera to take photos.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled) {
      setImages([...images, result.assets[0].uri]);
    }
  };

  const showImageOptions = () => {
    Alert.alert(
      'Add Photos',
      'Choose an option',
      [
        { text: 'Take Photo', onPress: takePhoto },
        { text: 'Choose from Library', onPress: pickImages },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const removeImage = (index) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const submitReport = async () => {
    if (!isOccupied) {
      Alert.alert("Unavailable", "You can only report damage after yoou are assigned to a hostel.");
      return;
    }
    if (!description.trim()) {
      Alert.alert("Missing Description", "Please describe the damage");
      return;
    }

    const landlordId = profileData?.hostel?.landlord_id;
    if (!landlordId) {
      Alert.alert("Missing Landlord", "Could not find landlord for your hostel.");
      return;
    }

    try {
      setSubmitting(true);
      await createDamageReport({
        landlord_id: landlordId,
        description: description.trim(),
        location: location.trim(),
        priority,
        images,
      });

      setDescription("");
      setPriority("medium");
      setLocation("");
      setImages([]);
      await loadReports();

      Alert.alert("Report submitted", "Your damage report has been sent to the landlord.");
    } catch (error) {
      console.error("Submit report failed:", error?.response?.data || error);
      Alert.alert("Error", "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (date) => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  };

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'high': return '#ef4444';
      case 'medium': return '#f59e0b';
      case 'low': return '#3b82f6';
      default: return colors.textMuted;
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending': return '#f59e0b';
      case 'in-progress': return '#3b82f6';
      case 'resolved': return '#10b981';
      default: return colors.textMuted;
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending': return 'alert-circle';
      case 'in-progress': return 'time';
      case 'resolved': return 'checkmark-circle';
      default: return 'help-circle';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'pending': return 'Pending';
      case 'in-progress': return 'In Progress';
      case 'resolved': return 'Resolved';
      default: return status;
    }
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>Loading reports...</Text>
      </View>
    );
  }

  if (!isOccupied) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.background }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Damage Reports</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.unavailableContainer}>
          <View style={[styles.unavailableCard, { backgroundColor: colors.card }]}> 
            <Ionicons name="lock-closed" size={36} color={colors.primary} />
            <Text style={[styles.unavailableTitle, { color: colors.textDark }]}>Feature unavailable</Text>
            <Text style={[styles.unavailableText, { color: colors.textMuted }]}> 
              Damage reporting is only available after you are occupied in a hostel.
            </Text>
            <TouchableOpacity
              style={[styles.unavailableButton, { backgroundColor: colors.primary }]}
              onPress={() => router.push('/(tenant)/Search')}
            >
              <Text style={styles.unavailableButtonText}>Browse Hostels</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.background }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={colors.textDark} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textDark }]}>Damage Reports</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
      >
        {/* Report Form Card */}
        <View style={[styles.formCard, { backgroundColor: colors.card, marginHorizontal: 16, marginTop: 16 }]}>
          <View style={styles.formContent}>
            <Text style={[styles.formTitle, { color: colors.textDark }]}>
              {categoryName ? `Report ${categoryName} Issue` : 'Report New Damage'}
            </Text>
            <Text style={[styles.formSubtitle, { color: colors.textMuted }]}>
              {categoryExamples ? `Common issues: ${categoryExamples}` : 'Describe any damage in your room or common areas'}
            </Text>

            {/* Location Input */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Location (Optional)</Text>
              <View style={[styles.inputWrapper, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
                <Ionicons name="location-sharp" size={18} color={colors.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={[styles.input, { color: colors.textDark }]}
                  placeholder="e.g., Master Bedroom, Kitchen"
                  placeholderTextColor={colors.textMuted + '80'}
                  value={location}
                  onChangeText={setLocation}
                />
              </View>
            </View>

            {/* Description Input */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Description *</Text>
              <View style={[styles.textAreaWrapper, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
                <TextInput
                  style={[styles.textArea, { color: colors.textDark }]}
                  placeholder="What damage occurred? Where exactly? When did you notice it?"
                  placeholderTextColor={colors.textMuted + '80'}
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={4}
                  textAlignVertical="top"
                />
              </View>
              <Text style={[styles.charCount, { color: colors.textMuted }]}>{description.length} characters</Text>
            </View>

            {/* Priority Selector */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Priority Level</Text>
              <View style={styles.priorityContainer}>
                {['low', 'medium', 'high'].map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[
                      styles.priorityButton,
                      { backgroundColor: colors.inputBackground, borderColor: colors.border },
                      priority === p && { backgroundColor: getPriorityColor(p) + '20', borderColor: getPriorityColor(p) }
                    ]}
                    onPress={() => setPriority(p)}
                  >
                    <Text style={[
                      styles.priorityText,
                      { color: colors.textMuted },
                      priority === p && { color: getPriorityColor(p), fontWeight: '700' }
                    ]}>
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Image Upload */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textDark }]}>Attach Photos (Optional)</Text>
              
              <TouchableOpacity
                style={[styles.uploadArea, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}
                onPress={showImageOptions}
              >
                <Ionicons name="image-sharp" size={32} color={colors.textMuted} />
                <Text style={[styles.uploadText, { color: colors.textDark }]}>Tap to add photos</Text>
                <Text style={[styles.uploadSubtext, { color: colors.textMuted }]}>Take a photo or choose from library</Text>
              </TouchableOpacity>

              {/* Image Previews */}
              {images.length > 0 && (
                <View style={styles.imagePreviewContainer}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {images.map((image, index) => (
                      <View key={index} style={styles.imagePreviewWrapper}>
                        <TouchableOpacity
                          onPress={() => {
                            setSelectedImage(image);
                            setImageModalVisible(true);
                          }}
                        >
                          <Image source={{ uri: image }} style={styles.imagePreview} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.removeImageButton}
                          onPress={() => removeImage(index)}
                        >
                          <Ionicons name="close-circle" size={24} color="#ef4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>

            {/* Submit Button */}
            <TouchableOpacity
              style={[styles.submitButton, { backgroundColor: colors.primary }]}
              onPress={submitReport}
              activeOpacity={0.8}
            >
              <Text style={styles.submitButtonText}>Submit Report</Text>
              <Ionicons name="arrow-forward-sharp" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Reports List */}
        <View style={styles.reportsSection}>
          <Text style={[styles.reportsTitle, { color: colors.textDark }]}>Your Reports</Text>
          
          {reports.length === 0 ? (
            <View style={[styles.emptyState, { backgroundColor: colors.card }]}>
              <Ionicons name="document-text-outline" size={48} color={colors.textMuted} />
              <Text style={[styles.emptyStateTitle, { color: colors.textDark }]}>No Reports Yet</Text>
              <Text style={[styles.emptyStateText, { color: colors.textMuted }]}>
                Your damage reports will appear here
              </Text>
            </View>
          ) : (
            reports.map((report) => (
              <View key={report.id} style={[styles.reportCard, { backgroundColor: colors.card }]}>
                {/* Report Header */}
                <View style={styles.reportHeader}>
                  <View style={styles.reportHeaderLeft}>
                    <Text style={[styles.reportDescription, { color: colors.textDark }]} numberOfLines={2}>
                      {report.description}
                    </Text>
                    {report.location && (
                      <View style={styles.reportLocation}>
                        <Ionicons name="location-sharp" size={12} color={colors.textMuted} />
                        <Text style={[styles.reportLocationText, { color: colors.textMuted }]}>
                          {report.location}
                        </Text>
                      </View>
                    )}
                  </View>
                  <View style={[styles.priorityBadge, { backgroundColor: getPriorityColor(report.priority) + '20' }]}>
                    <Text style={[styles.priorityBadgeText, { color: getPriorityColor(report.priority) }]}>
                      {report.priority}
                    </Text>
                  </View>
                </View>

                {/* Category Badge */}
                {report.categoryName && (
                  <View style={[styles.categoryBadge, { backgroundColor: colors.primary + '15' }]}>
                    <Ionicons name="construct-sharp" size={12} color={colors.primary} />
                    <Text style={[styles.categoryBadgeText, { color: colors.primary }]}>
                      {report.categoryName}
                    </Text>
                  </View>
                )}

                {/* Status & Date */}
                <View style={styles.reportMeta}>
                  <View style={[styles.statusBadge, { backgroundColor: getStatusColor(report.status) + '20' }]}>
                    <Ionicons name={getStatusIcon(report.status)} size={12} color={getStatusColor(report.status)} />
                    <Text style={[styles.statusText, { color: getStatusColor(report.status) }]}>
                      {getStatusLabel(report.status)}
                    </Text>
                  </View>
                  <Text style={[styles.reportDate, { color: colors.textMuted }]}>
                    {formatDate(report.createdAt)}
                  </Text>
                </View>

                {/* Timeline */}
                <View style={styles.timelineContainer}>
                  <View style={[styles.timelineItem, { borderColor: colors.border }]}>
                    <Text style={[styles.timelineLabel, { color: colors.textMuted }]}>Submitted</Text>
                    <Text style={[styles.timelineValue, { color: colors.textDark }]}>
                      {formatDate(report.createdAt)}
                    </Text>
                  </View>
                  {report.inProgressAt && (
                    <View style={[styles.timelineItem, { borderColor: colors.border }]}>
                      <Text style={[styles.timelineLabel, { color: colors.textMuted }]}>In Progress</Text>
                      <Text style={[styles.timelineValue, { color: colors.textDark }]}>
                        {formatDate(report.inProgressAt)}
                      </Text>
                    </View>
                  )}
                  {report.resolvedAt && (
                    <View style={[styles.timelineItem, { borderColor: colors.border }]}>
                      <Text style={[styles.timelineLabel, { color: colors.textMuted }]}>Resolved</Text>
                      <Text style={[styles.timelineValue, { color: colors.textDark }]}>
                        {formatDate(report.resolvedAt)}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Landlord Notes */}
                {report.landlordNotes && (
                  <View style={[styles.notesContainer, { backgroundColor: colors.primary + '10' }]}>
                    <Text style={[styles.notesLabel, { color: colors.primary }]}>Landlord's Note</Text>
                    <Text style={[styles.notesText, { color: colors.textDark }]}>{report.landlordNotes}</Text>
                  </View>
                )}

                {/* Report Images */}
                {report.images.length > 0 && (
                  <View style={styles.reportImages}>
                    <Text style={[styles.imagesLabel, { color: colors.textMuted }]}>
                      {report.images.length} photo{report.images.length > 1 ? 's' : ''}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {report.images.map((image, idx) => (
                        <TouchableOpacity
                          key={idx}
                          onPress={() => {
                            setSelectedImage(image);
                            setImageModalVisible(true);
                          }}
                          style={styles.reportImageWrapper}
                        >
                          <Image source={{ uri: image }} style={styles.reportImage} />
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}

              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Image Preview Modal */}
      <Modal
        visible={imageModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setImageModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setImageModalVisible(false)}
            >
              <Ionicons name="close-circle" size={32} color="#fff" />
            </TouchableOpacity>
            {selectedImage && (
              <Image source={{ uri: selectedImage }} style={styles.modalImage} resizeMode="contain" />
            )}
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '500',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  formCard: {
    borderRadius: 24,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
  },
  formContent: {
    padding: 20,
  },
  formTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 4,
  },
  formSubtitle: {
    fontSize: 14,
    marginBottom: 20,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  inputIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    height: 48,
    fontSize: 15,
  },
  textAreaWrapper: {
    borderRadius: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  textArea: {
    minHeight: 100,
    paddingTop: 12,
    fontSize: 15,
  },
  charCount: {
    fontSize: 11,
    marginTop: 4,
    textAlign: 'right',
  },
  priorityContainer: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  priorityText: {
    fontSize: 13,
    fontWeight: '600',
  },
  uploadArea: {
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  uploadText: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 8,
  },
  uploadSubtext: {
    fontSize: 12,
    marginTop: 4,
  },
  imagePreviewContainer: {
    marginTop: 12,
  },
  imagePreviewWrapper: {
    position: 'relative',
    marginRight: 8,
  },
  imagePreview: {
    width: 80,
    height: 80,
    borderRadius: 12,
  },
  removeImageButton: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: '#fff',
    borderRadius: 12,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    gap: 8,
    marginTop: 8,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  reportsSection: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  reportsTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 16,
  },
  emptyState: {
    padding: 40,
    borderRadius: 24,
    alignItems: 'center',
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptyStateText: {
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
  },
  reportCard: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
  },
  reportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  reportHeaderLeft: {
    flex: 1,
    marginRight: 12,
  },
  reportDescription: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  reportLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reportLocationText: {
    fontSize: 12,
  },
  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  priorityBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
    marginBottom: 12,
  },
  categoryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  reportMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reportDate: {
    fontSize: 11,
  },
  timelineContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  timelineItem: {
    flex: 1,
    alignItems: 'center',
    padding: 8,
    borderWidth: 1,
    borderRadius: 8,
    marginHorizontal: 2,
  },
  timelineLabel: {
    fontSize: 10,
    marginBottom: 2,
  },
  timelineValue: {
    fontSize: 10,
    fontWeight: '600',
  },
  notesContainer: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  notesText: {
    fontSize: 13,
  },
  reportImages: {
    marginBottom: 12,
  },
  imagesLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  reportImageWrapper: {
    marginRight: 8,
  },
  reportImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ef4444',
    gap: 8,
  },
  deleteButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: width,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
  },
  modalImage: {
    width: width,
    height: width,
  },
  confirmModal: {
    width: width * 0.8,
    padding: 24,
    borderRadius: 24,
    alignItems: 'center',
  },
  confirmTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 8,
  },
  confirmText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  unavailableContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  unavailableCard: {
    width: '100%',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
  },
  unavailableTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 10,
  },
  unavailableText: {
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 20,
  },
  unavailableButton: {
    marginTop: 18,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  unavailableButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
});