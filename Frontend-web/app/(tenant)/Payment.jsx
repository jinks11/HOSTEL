import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useForegroundRefresh } from "../../components/useForegroundRefresh";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getContract, getMyApplications, getPaymentHistory, initiatePayment, verifyPayment } from "../../lib/api";

const METHODS = [
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
  { value: "mtn_momo", label: "MTN Mobile Money", needsPhone: true },
  { value: "airtel_money", label: "Airtel Money", needsPhone: true },
  { value: "zamtel_kwacha", label: "Zamtel Kwacha", needsPhone: true },
];
const statusLabels = { pending: "Pending", processing: "Processing", success: "Paid", failed: "Failed", cancelled: "Cancelled", refunded: "Refunded" };
const isPending = (payment) => payment && ["pending", "processing"].includes(payment.status);

export default function Payment() {
  const router = useRouter();
  const { contractId, reference, renewalId } = useLocalSearchParams();
  const { user, loadingAuth } = useAuth();
  const { colors } = useTheme();
  const [contract, setContract] = useState(null);
  const [applications, setApplications] = useState([]);
  const [history, setHistory] = useState([]);
  const [method, setMethod] = useState(METHODS[0]);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const checkedReturn = useRef(null);

  const pendingPayments = history.some(isPending);

  const load = useCallback(async (isCurrent = () => true) => {
    const [payments, target, currentApplications] = await Promise.all([
      getPaymentHistory(),
      contractId ? getContract(contractId) : getMyApplications(),
      contractId && renewalId ? getMyApplications() : Promise.resolve(null),
    ]);
    if (!isCurrent()) return;
    setHistory(payments.data.results ?? payments.data);
    setContract(contractId ? target.data : null);
    const applicationData = contractId ? currentApplications?.data : target.data;
    setApplications(applicationData?.results ?? applicationData ?? []);
  }, [contractId, renewalId]);

  useForegroundRefresh(load, { enabled: Boolean(user && pendingPayments && !busy && !loading) });

  const run = useCallback(async (action) => {
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(getApiError(failure, "Could not complete the payment request. Please try again."));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!user) return;
    setLoading(true);
    run(load).finally(() => setLoading(false));
  }, [user, load, run]));

  const start = async () => {
    setBusy(true);
    await run(async () => {
      const { data } = await initiatePayment(contract.id, method.value, method.needsPhone ? phone.trim() : "", renewal?.id);
      setHistory((old) => [{ ...data.payment, payment_url: data.payment_url }, ...old.filter((entry) => entry.reference !== data.payment.reference)]);
      if (data.payment_url) await load();
    });
    setBusy(false);
  };

  const checkStatus = useCallback(async (paymentReference) => {
    setBusy(true);
    await run(async () => {
      await verifyPayment(paymentReference);
      await load();
    });
    setBusy(false);
  }, [load, run]);

  const openCheckout = (url) => run(async () => {
    if (typeof url !== "string" || !["https:", "http:"].includes(new URL(url).protocol)) {
      throw new Error("Unsupported checkout link");
    }
    await Linking.openURL(url);
  });

  const returnedPayment = history.find((entry) => entry.reference === reference);
  useEffect(() => {
    if (typeof reference !== "string" || !isPending(returnedPayment) || checkedReturn.current === reference) return;
    checkedReturn.current = reference;
    checkStatus(reference);
  }, [reference, returnedPayment, checkStatus]);

  const application = applications.find((entry) => String(entry.contract_id) === contractId);
  const renewal = renewalId ? application?.renewals?.find((entry) => String(entry.id) === renewalId) : null;
  const records = contractId ? history.filter((entry) =>
    String(entry.contract) === contractId && (renewalId ? String(entry.renewal) === renewalId : !entry.renewal),
  ) : history;
  const currentPayment = records.find(isPending);
  const deadlinePassed = contract?.payment_deadline && Date.parse(contract.payment_deadline) <= Date.now();
  const initialDue = contract?.immutable && !contract.payment_made && contract.application?.status === "ACCEPTED" && !deadlinePassed;
  const renewalDue = renewal?.status === "signed" && !renewal.paid_at && renewal.amount != null;
  const canPay = String(contract?.id) === contractId && (renewalId ? renewalDue : initialDue) && !currentPayment;
  const amountDue = renewalId ? renewal?.amount : contract?.checkout_amount;
  const cardStyle = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const bodyStyle = [formStyles.body, { color: colors.textMuted }];

  return (
    <ResponsiveShell userType="tenant" hideNav={!user}>
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Payments</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {loadingAuth || (user && loading) ? <ActivityIndicator color={colors.primary} /> : !user ? (
          <FormButton label="Log in to view payments" onPress={() => router.replace({ pathname: "/Login", params: reference ? { paymentReference: reference } : {} })} />
        ) : (
          <>
            {reference && (
              <View style={cardStyle}>
                <Text accessibilityLiveRegion="polite" style={bodyStyle}>{returnedPayment
                  ? returnedPayment.reference + " \u00b7 " + (statusLabels[returnedPayment.status] ?? returnedPayment.status)
                  : "This reference was not found in your payment history."}</Text>
                {isPending(returnedPayment) && <FormButton label="Check payment status" secondary disabled={busy} onPress={() => checkStatus(reference)} />}
              </View>
            )}
            {!contractId && applications.flatMap((app) => {
              if (!app.contract_id) return [];
              const links = [];
              if (app.status === "ACCEPTED") {
                links.push(<View key={app.id} style={cardStyle}>
                  <Text style={[formStyles.heading, { color: colors.textDark }]}>{app.hostel_name}</Text>
                  <FormButton label="View rent due" onPress={() => router.push({ pathname: "/(tenant)/Payment", params: { contractId: app.contract_id } })} />
                </View>);
              }
              for (const record of app.renewals ?? []) {
                if (record.status !== "signed" || record.paid_at) continue;
                links.push(<View key={"renewal-" + record.id} style={cardStyle}>
                  <Text style={[formStyles.heading, { color: colors.textDark }]}>{app.hostel_name}</Text>
                  <Text style={bodyStyle}>Renewal rent · ZMW {record.amount}</Text>
                  <FormButton label="Pay renewal rent" onPress={() => router.push({
                    pathname: "/(tenant)/Payment", params: { contractId: app.contract_id, renewalId: record.id },
                  })} />
                </View>);
              }
              return links;
            })}
            {contract && (
              <View style={cardStyle}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>{contract.application?.block?.name || "Hostel contract"}</Text>
                {renewalId && !renewal && <Text style={bodyStyle}>This renewal is unavailable.</Text>}
                {(renewalId ? renewal?.paid_at : contract.payment_made) && <Text style={bodyStyle}>Payment recorded.</Text>}
                {!renewalId && deadlinePassed && !contract.payment_made && <Text style={bodyStyle}>The payment deadline has passed.</Text>}
                {!contract.immutable && <Text style={bodyStyle}>Sign your contract before making a payment.</Text>}
                {currentPayment && (
                  <>
                    <Text style={bodyStyle}>Checkout reference · {currentPayment.reference}</Text>
                    {currentPayment.payment_url && <FormButton label="Continue to checkout" disabled={busy} onPress={() => openCheckout(currentPayment.payment_url)} />}
                    <FormButton label="Check payment status" secondary disabled={busy} onPress={() => checkStatus(currentPayment.reference)} />
                  </>
                )}
                {canPay && (
                  <>
                    <Text style={bodyStyle}>{renewalId ? "Renewal rent" : "Amount due"} · ZMW {amountDue}</Text>
                    <View style={formStyles.row}>
                      {METHODS.map((option) => (
                        <FormButton key={option.value} label={option.label} secondary={method.value !== option.value} disabled={busy} onPress={() => setMethod(option)} />
                      ))}
                    </View>
                    {method.needsPhone && <FormField label="Mobile money phone number" keyboardType="phone-pad" maxLength={15} value={phone} onChangeText={setPhone} />}
                    <FormButton label={busy ? "Please wait…" : "Start payment"} disabled={busy || (method.needsPhone && !phone.trim())} onPress={start} />
                  </>
                )}
              </View>
            )}
            <Text accessibilityRole="header" style={[formStyles.heading, { color: colors.textDark }]}>Payment history</Text>
            {!records.length && <Text style={bodyStyle}>No payments recorded yet.</Text>}
            {records.map((payment) => (
              <View key={payment.reference} style={cardStyle}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>{payment.hostel_name}</Text>
                <Text style={bodyStyle}>{payment.renewal ? "Renewal" : "Initial rent"} · {payment.currency} {payment.amount} · {statusLabels[payment.status] ?? payment.status}</Text>
                <Text selectable style={bodyStyle}>Reference: {payment.reference}</Text>
                <Text style={bodyStyle}>{METHODS.find((option) => option.value === payment.payment_method)?.label ?? payment.payment_method} · {
                  payment.paid_at ? "Paid " + new Date(payment.paid_at).toLocaleDateString() : "Started " + new Date(payment.created_at).toLocaleDateString()
                }</Text>
                {(!contractId || payment.reference !== currentPayment?.reference) && isPending(payment) && (
                  <View style={formStyles.row}>
                    {!!payment.payment_url && <FormButton label="Open checkout" onPress={() => openCheckout(payment.payment_url)} />}
                    <FormButton label="Check status" secondary disabled={busy} onPress={() => checkStatus(payment.reference)} />
                  </View>
                )}
              </View>
            ))}
            {contractId && <FormButton label="All payments" secondary onPress={() => router.replace("/(tenant)/Payment")} />}
          </>
        )}
      </ScrollView>
    </ResponsiveShell>
  );
}
