import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import { getApiError, getManagedHostel, setManagedCaretaker } from "../lib/api";
import { FormButton, FormField, formStyles } from "./FormControls";
import { showConfirm } from "../lib/dialogs";

export default function CaretakerAccess({ hostelId, initialEmail }) {
  const { colors } = useTheme();
  const [linkedEmail, setLinkedEmail] = useState(initialEmail ?? "");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [loading, setLoading] = useState(initialEmail === undefined);
  const [canManage, setCanManage] = useState(initialEmail !== undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await getManagedHostel(hostelId);
      setCanManage(data.can_manage_caretaker);
      setLinkedEmail(data.caretaker_email ?? "");
      setEmail(data.caretaker_email ?? "");
    } catch (failure) {
      setError(getApiError(failure, "Could not load caretaker access."));
    } finally {
      setLoading(false);
    }
  }, [hostelId]);

  useEffect(() => {
    if (initialEmail === undefined) load();
  }, [initialEmail, load]);

  const save = async (nextEmail) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await setManagedCaretaker(hostelId, nextEmail);
      setLinkedEmail(nextEmail ?? "");
      setEmail(nextEmail ?? "");
      setNotice(nextEmail ? "Caretaker access granted." : "Caretaker access removed.");
    } catch (failure) {
      setError(getApiError(failure, "Could not update caretaker access."));
    } finally {
      setSaving(false);
    }
  };

  if (!loading && !error && !canManage) return null;

  const body = [formStyles.body, { color: colors.textMuted }];
  const nextEmail = email.trim();
  return (
    <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[formStyles.heading, { color: colors.textDark }]}>Caretaker access</Text>
      {loading ? <Text style={body}>Loading caretaker access...</Text> : null}
      {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
      {!loading && canManage && (
        <>
          <Text style={body}>
            Enter the email the caretaker uses to sign in to HMS. This grants access to this hostel's caretaker dashboard and saves immediately.
          </Text>
          <Text style={body}>{linkedEmail ? `Linked account: ${linkedEmail}` : "No caretaker account linked."}</Text>
          <FormField label="Caretaker account email" value={email} onChangeText={setEmail}
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" editable={!saving} />
          <View style={formStyles.row}>
            <FormButton label={linkedEmail ? "Change caretaker" : "Grant access"}
              disabled={saving || !nextEmail || nextEmail.toLowerCase() === linkedEmail.toLowerCase()}
              onPress={() => save(nextEmail)} />
            {linkedEmail ? (
              <FormButton secondary label="Remove access" disabled={saving}
                onPress={() => showConfirm(
                  "Remove caretaker access?",
                  "The linked account will lose access to this hostel's caretaker dashboard.",
                  () => save(null),
                  { confirmText: "Remove", destructive: true },
                )} />
            ) : null}
          </View>
        </>
      )}
      {!loading && error && !canManage && <FormButton secondary label="Retry" onPress={load} />}
    </View>
  );
}
