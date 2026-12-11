import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getProfile, updateProfile } from "../../lib/api";

export default function PersonalDetails() {
  const router = useRouter();
  const { colors } = useTheme();
  const [original, setOriginal] = useState(null);
  const [details, setDetails] = useState({ name: "", email: "", phone: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await getProfile();
      const profile = { name: data.name ?? "", email: data.email ?? "", phone: data.phone ?? "" };
      setOriginal(profile);
      setDetails(profile);
    } catch (failure) {
      setError(getApiError(failure, "Could not load your profile."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const close = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(super_admin)/Profile");
    }
  };

  const changeField = (field, value) => setDetails((current) => ({ ...current, [field]: value }));

  const emailChanged = original && details.email.trim() !== original.email.trim();
  const save = async () => {
    if (saving || !original || !details.name.trim() || !details.email.trim()) return;
    setSaving(true);
    setError("");
    try {
      const payload = new FormData();
      for (const [field, value] of Object.entries(details)) {
        const trimmed = value.trim();
        if (trimmed !== original[field].trim()) payload.append(field, trimmed);
      }
      if (emailChanged) payload.append("current_password", currentPassword);
      await updateProfile(payload);
      close();
    } catch (failure) {
      setError(getApiError(failure, "Could not save your profile. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = original && Object.keys(details).some(
    (field) => details[field].trim() !== original[field].trim(),
  );

  return (
    <ResponsiveShell userType="super_admin">
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>
          Edit profile
        </Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {loading ? <ActivityIndicator accessibilityLabel="Loading profile" color={colors.primary} /> : null}
        {!loading && original ? (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <FormField label="Name" value={details.name} onChangeText={(value) => changeField("name", value)} editable={!saving} />
            <FormField label="Email address" value={details.email} onChangeText={(value) => changeField("email", value)} keyboardType="email-address" autoCapitalize="none" editable={!saving} />
            {emailChanged ? (
              <FormField label="Current password" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry autoComplete="current-password" editable={!saving} />
            ) : null}
            <FormField label="Phone number" value={details.phone} onChangeText={(value) => changeField("phone", value)} keyboardType="phone-pad" editable={!saving} />
            <View style={formStyles.row}>
              <FormButton label="Cancel" onPress={close} disabled={saving} secondary />
              <FormButton
                label={saving ? "Saving..." : "Save changes"}
                onPress={save}
                disabled={saving || !hasChanges || !details.name.trim() || !details.email.trim() || (emailChanged && !currentPassword)}
              />
            </View>
          </View>
        ) : null}
        {!loading && !original ? (
          <View style={formStyles.row}>
            <FormButton label="Back to profile" onPress={close} secondary />
            <FormButton label="Retry" onPress={load} />
          </View>
        ) : null}
      </ScrollView>
    </ResponsiveShell>
  );
}
