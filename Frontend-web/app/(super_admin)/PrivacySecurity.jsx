import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { changePassword, getApiError } from "../../lib/api";

const emptyPassword = { old_password: "", new_password: "", confirm_password: "" };

export default function PrivacySecurity() {
  const router = useRouter();
  const { colors } = useTheme();
  const [password, setPassword] = useState(emptyPassword);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const card = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const body = [formStyles.body, { color: colors.textMuted }];
  const heading = [formStyles.heading, { color: colors.textDark }];
  const updateField = (key, value) => setPassword((current) => ({ ...current, [key]: value }));
  const canSubmit = password.old_password && password.new_password && password.new_password === password.confirm_password;

  const save = async () => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await changePassword(password);
      setPassword(emptyPassword);
      setNotice("Password updated.");
    } catch (failure) {
      setError(getApiError(failure, "Could not update your password."));
    } finally {
      setWorking(false);
    }
  };

  return (
    <ResponsiveShell userType="super_admin">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Privacy &amp; Security</Text>
        <View style={card}>
          <Text style={heading}>Profile and property contacts</Text>
          <Text style={body}>HMS uses your profile details for account access. Hostel listings can display your landlord name and contact details to prospective tenants.</Text>
          <FormButton label="Review my profile details" secondary onPress={() => router.push("/(super_admin)/PersonalDetails")} />
          <FormButton label="Manage caretaker access" secondary onPress={() => router.push("/RoomAssignments")} />
        </View>
        <View style={card}>
          <Text style={heading}>Change password</Text>
          {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
          {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
          <FormField label="Current password" value={password.old_password} onChangeText={(value) => updateField("old_password", value)} secureTextEntry autoCapitalize="none" editable={!working} />
          <FormField label="New password" value={password.new_password} onChangeText={(value) => updateField("new_password", value)} secureTextEntry autoCapitalize="none" editable={!working} />
          <FormField label="Confirm new password" value={password.confirm_password} onChangeText={(value) => updateField("confirm_password", value)} secureTextEntry autoCapitalize="none" editable={!working} />
          {password.confirm_password && password.new_password !== password.confirm_password ? <Text style={formStyles.error}>Passwords do not match.</Text> : null}
          <FormButton label={working ? "Saving..." : "Change password"} onPress={save} disabled={working || !canSubmit} />
        </View>
        <FormButton label="Back to profile" secondary onPress={() => router.replace("/(super_admin)/Profile")} />
      </ScrollView>
    </ResponsiveShell>
  );
}
