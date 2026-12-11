import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { getApiError, getPaymentHistory } from "../../services/api";
import { FormButton, formStyles } from "../../components/FormControls";
import { useTheme } from "../../contexts/ThemeContext";

export default function PaymentHistory() {
  const { colors } = useTheme();
  const router = useRouter();
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let current = true;
    setLoading(true);
    setError("");
    getPaymentHistory().then(({ data }) => {
      if (current) setRows(data.results ?? data);
    }).catch((failure) => {
      if (current) setError(getApiError(failure, "Could not load payment history."));
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [attempt]));
  const text = { color: colors.textDark };
  return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={formStyles.page}>
      <FormButton secondary label="Back" onPress={() => router.back()} />
      <Text accessibilityRole="header" style={[formStyles.title, text]}>Payment history</Text>
      {loading ? <ActivityIndicator /> : error ? <>
        <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text>
        <FormButton label="Retry" onPress={() => setAttempt((i) => i + 1)} />
      </> : rows.length === 0 ? <Text style={text}>No payments recorded yet.</Text> : rows.map((p) => (
        <View key={p.reference} style={[formStyles.card, { borderColor: colors.border }]}>
          <Text style={[formStyles.heading, text]}>{p.hostel_name}</Text>
          <Text style={text}>{p.renewal ? "Renewal" : "Initial rent"} · {p.currency} {p.amount} · {p.status}</Text>
          <Text style={text}>{new Date(p.created_at).toLocaleDateString()}</Text>
          <Text selectable style={text}>{p.reference}</Text>
        </View>
      ))}
    </ScrollView>
  </SafeAreaView>;
}
