import React, { useCallback, useState } from "react";
import { ActivityIndicator, Image, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { createDamageReport, getApiError, getMyDamageReports, getProfile, loadPrivateImage } from "../../lib/api";

const PRIORITIES = ["low", "medium", "high"];

export default function DamageReport() {
  const { colors } = useTheme();
  const [hostel, setHostel] = useState(null);
  const [reports, setReports] = useState([]);
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [priority, setPriority] = useState("low");
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [profile, list] = await Promise.all([getProfile(), getMyDamageReports()]);
      setHostel(profile.data.hostel);
      const records = list.data.results ?? list.data;
      setReports(await Promise.all(records.map(async (report) => ({
        ...report,
        images: (await Promise.all((report.images ?? []).map(
          (uri) => loadPrivateImage(uri).catch(() => null),
        ))).filter(Boolean),
      }))));
    } catch (failure) {
      setError(getApiError(failure, "Could not load damage reports."));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const attachImages = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true });
      if (!result.canceled) setImages((previous) => [...previous, ...result.assets]);
    } catch {
      setError("Could not open the image picker.");
    }
  };

  const submit = async () => {
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const data = new FormData();
      data.append("landlord_id", String(hostel.landlord_id));
      data.append("hostel_id", String(hostel.id));
      data.append("description", description.trim());
      data.append("location", location.trim());
      data.append("priority", priority);
      for (const [index, image] of images.entries()) {
        const name = image.fileName || `damage-${index + 1}`;
        if (Platform.OS === "web") {
          const file = image.file || await (await fetch(image.uri)).blob();
          data.append("uploaded_images", file, name);
        } else {
          data.append("uploaded_images", { uri: image.uri, name, type: image.mimeType || "image/jpeg" });
        }
      }
      await createDamageReport(data);
      setDescription("");
      setLocation("");
      setPriority("low");
      setImages([]);
      setNotice("Report sent to your landlord.");
      await load();
    } catch (failure) {
      setError(getApiError(failure, "Could not submit the damage report."));
    } finally {
      setSubmitting(false);
    }
  };

  const cardStyle = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const bodyStyle = [formStyles.body, { color: colors.textMuted }];

  return (
    <ResponsiveShell userType="tenant">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Damage reports</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={bodyStyle}>{notice}</Text> : null}
        {loading ? <ActivityIndicator color={colors.primary} /> : (
          <>
            {hostel?.landlord_id ? (
              <View style={cardStyle}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>Report damage at {hostel.name}</Text>
                <FormField label="Location" placeholder="For example, second-floor bathroom" maxLength={255} value={location} onChangeText={setLocation} />
                <FormField label="Description" multiline value={description} onChangeText={setDescription} />
                <Text style={bodyStyle}>Priority</Text>
                <View style={formStyles.row}>
                  {PRIORITIES.map((value) => (
                    <FormButton key={value} label={value[0].toUpperCase() + value.slice(1)} secondary={priority !== value} disabled={submitting} onPress={() => setPriority(value)} />
                  ))}
                </View>
                <View style={formStyles.row}>
                  {images.map((image, index) => (
                    <View key={`${image.uri}-${index}`}>
                      <Image accessibilityLabel={`Attachment ${index + 1}`} source={{ uri: image.uri }} style={styles.thumbnail} />
                      <FormButton label={`Remove photo ${index + 1}`} secondary disabled={submitting} onPress={() => setImages((current) => current.filter((_, position) => position !== index))} />
                    </View>
                  ))}
                </View>
                <View style={formStyles.row}>
                  <FormButton label="Add photos" secondary disabled={submitting} onPress={attachImages} />
                  <FormButton label={submitting ? "Sending…" : "Submit report"} disabled={submitting || !location.trim() || !description.trim()} onPress={submit} />
                </View>
              </View>
            ) : !error && <Text style={bodyStyle}>You need a current hostel to submit a damage report.</Text>}
            <Text accessibilityRole="header" style={[formStyles.heading, { color: colors.textDark }]}>Your reports</Text>
            {!reports.length && !error && <Text style={bodyStyle}>No damage reports yet.</Text>}
            {reports.map((report) => (
              <View key={report.id} style={cardStyle}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>{report.location}</Text>
                <Text style={bodyStyle}>{report.status_display} · {report.priority_display} priority</Text>
                <Text style={bodyStyle}>{report.description}</Text>
                {report.landlord_note && <Text style={bodyStyle}>Landlord note: {report.landlord_note}</Text>}
                {!!report.images?.length && (
                  <View style={formStyles.row}>
                    {report.images.map((image) => (
                      <Image key={image} accessibilityLabel="Damage report photo" source={{ uri: image }} style={styles.thumbnail} />
                    ))}
                  </View>
                )}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  thumbnail: { width: 118, height: 88, borderRadius: 8, marginBottom: 6 },
});
