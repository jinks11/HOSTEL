import React, { useState } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "./FormControls";
import { useTheme } from "../contexts/ThemeContext";
import { decideRenewal, getApiError } from "../lib/api";

export default function TenantRenewal({ record, contractId, active, reload }) {
  const { colors } = useTheme();
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(getApiError(failure, "Could not update the renewal. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  const decide = (decision) => run(async () => {
    await decideRenewal(record.id, decision, name.trim());
    await reload();
  });
  const text = { color: colors.textDark };
  return (
    <View style={[formStyles.card, { borderColor: colors.border }]}>
      <Text style={[formStyles.heading, text]}>Renewal · {record.start_date} to {record.end_date}</Text>
      <Text style={text}>{record.terms}</Text>
      {record.amount != null && <Text style={text}>Renewal rent · ZMW {record.amount} · Due {record.start_date}</Text>}
      {record.status === "recorded" && <Text style={text}>Previously agreed renewal</Text>}
      {record.status === "declined" && <Text style={text}>Renewal declined</Text>}
      {record.signed_at && <Text style={text}>Signed by {record.signed_name} · {new Date(record.signed_at).toLocaleDateString()}</Text>}
      {record.paid_at && <Text style={text}>Renewal rent paid</Text>}
      {active && record.status === "offered" && <>
        <FormField label="Full name for your signature" value={name} onChangeText={setName} maxLength={150} />
        <FormButton label="Sign and accept renewal" disabled={busy || !name.trim()} onPress={() => decide("sign")} />
        <FormButton label="Decline renewal" secondary disabled={busy} onPress={() => decide("decline")} />
      </>}
      {record.status === "signed" && !record.paid_at && (
        <FormButton label="Pay renewal rent" disabled={busy} onPress={() => router.push({
          pathname: "/(tenant)/Payment", params: { contractId, renewalId: record.id },
        })} />
      )}
      {!!error && <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text>}
    </View>
  );
}
