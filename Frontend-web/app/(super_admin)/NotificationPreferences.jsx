import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getNotificationPreferences, updateNotificationPreferences } from "../../lib/api";

const channels = [
  { key: "in_app_notifications", title: "In-app notifications", description: "Receive new application, payment, and maintenance updates in HMS." },
  { key: "email_notifications", title: "Email notifications", description: "Receive account activity by email when HMS sends email for that event." },
];

export default function NotificationPreferences() {
  const router = useRouter();
  const { colors } = useTheme();
  const [preferences, setPreferences] = useState(null);
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const { data } = await getNotificationPreferences();
      setSaved(data);
      setPreferences(data);
    } catch (failure) {
      setError(getApiError(failure, "Could not load your notification preferences."));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const { data } = await updateNotificationPreferences(preferences);
      setSaved(data);
      setPreferences(data);
      setNotice("Notification preferences saved.");
    } catch (failure) {
      setError(getApiError(failure, "Could not save your notification preferences."));
    } finally {
      setWorking(false);
    }
  };

  const changed = preferences && channels.some(({ key }) => preferences[key] !== saved[key]);
  return (
    <ResponsiveShell userType="super_admin">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Notification preferences</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.textDark }}>{notice}</Text> : null}
        {loading ? <ActivityIndicator accessibilityLabel="Loading preferences" color={colors.primary} /> : preferences ? (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {channels.map(({ key, title, description }) => (
              <View key={key} style={formStyles.row}>
                <View style={{ flex: 1, minWidth: 160 }}>
                  <Text style={[formStyles.heading, { color: colors.textDark }]}>{title}</Text>
                  <Text style={[formStyles.body, { color: colors.textMuted }]}>{description}</Text>
                </View>
                <Switch accessibilityLabel={title} value={preferences[key]} disabled={working}
                  onValueChange={(value) => setPreferences((current) => ({ ...current, [key]: value }))} />
              </View>
            ))}
            <FormButton label={working ? "Saving..." : "Save preferences"} disabled={working || !changed} onPress={save} />
          </View>
        ) : <FormButton label="Retry" secondary onPress={load} />}
        <FormButton label="Back to profile" secondary onPress={() => router.replace("/(super_admin)/Profile")} />
      </ScrollView>
    </ResponsiveShell>
  );
}
