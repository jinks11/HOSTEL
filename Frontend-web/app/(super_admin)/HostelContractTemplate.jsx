import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getHostelContractTemplate, updateHostelContractTemplate } from "../../lib/api";

export default function HostelContractTemplate() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const [template, setTemplate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setTemplate(null);
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (!id) throw new Error("Choose a hostel to edit its contract template.");
      const { data } = await getHostelContractTemplate(id);
      setTemplate(data);
    } catch (failure) {
      setError(getApiError(failure, "Could not load the contract template."));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const change = (field, value) => {
    setNotice("");
    setTemplate((current) => ({ ...current, [field]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data } = await updateHostelContractTemplate(id, template);
      setTemplate(data);
      setNotice("Contract template saved.");
    } catch (failure) {
      setError(getApiError(failure, "Could not save the contract template."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveShell userType="super_admin">
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Contract template</Text>
        <FormButton secondary label="Back to hostel" onPress={() => router.replace({
          pathname: id ? "/(super_admin)/HostelDetails" : "/(super_admin)/Hostels",
          params: id ? { id } : {},
        })} />
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.textDark }}>{notice}</Text> : null}
        {loading && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading contract template" />}
        {!loading && error && !template && id && <FormButton secondary label="Retry" onPress={load} />}
        {template && (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[formStyles.body, { color: colors.textMuted }]}>
              The updated title, terms, and rules apply to contracts when they are signed.
            </Text>
            <FormField label="Title" maxLength={200} value={template.title}
              onChangeText={(value) => change("title", value)} editable={!saving} />
            <FormField label="Terms and conditions" multiline value={template.hostel_terms}
              onChangeText={(value) => change("hostel_terms", value)} editable={!saving} />
            <FormField label="Hostel rules" multiline value={template.rules}
              onChangeText={(value) => change("rules", value)} editable={!saving} />
            <FormButton label={saving ? "Saving?" : "Save template"}
              disabled={saving || !template.title.trim()} onPress={save} />
          </View>
        )}
      </ScrollView>
    </ResponsiveShell>
  );
}
