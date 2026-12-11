import React, { useState } from "react";
import { Text, View } from "react-native";
import { FormButton, FormField, formStyles } from "./FormControls";
import { useTheme } from "../contexts/ThemeContext";
import { decideRenewal, getApiError, simulateCheckout, startRenewalPayment } from "../services/api";

export default function TenantRenewal({ record, contractId, active, reload }) {
  const { colors } = useTheme();
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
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
  const begin = () => run(async () => {
    const { data } = await startRenewalPayment(contractId, record.id);
    setReference(data.payment.reference);
  });
  const finish = (outcome) => run(async () => {
    await simulateCheckout(reference, outcome);
    setReference("");
    if (outcome === "failed") setError("Payment failed. You can start a new checkout.");
    else await reload();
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
      {record.status === "signed" && !record.paid_at && (reference ? <>
        <Text selectable style={text}>{reference}</Text>
        <FormButton label="Simulate successful payment" disabled={busy} onPress={() => finish("success")} />
        <FormButton label="Simulate failed payment" secondary disabled={busy} onPress={() => finish("failed")} />
      </> : <FormButton label="Start simulated renewal checkout" disabled={busy} onPress={begin} />)}
      {!!error && <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text>}
    </View>
  );
}
