import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../components/FormControls";
import { useTheme } from "../contexts/ThemeContext";
import { getApiError, resetPasswordConfirm, resetPasswordRequest, resetPasswordVerify } from "../lib/api";

export default function PasswordReset() {
  const router = useRouter();
  const { colors } = useTheme();
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const requestCode = async () => {
    await resetPasswordRequest(email.trim());
    setCode("");
    setStep("code");
  };

  const run = async (action) => {
    setError("");
    setSubmitting(true);
    try {
      await action();
    } catch (failure) {
      setError(getApiError(failure, "The password reset request failed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const submit = () => run(async () => {
    if (step === "email") {
      await requestCode();
    } else if (step === "code") {
      await resetPasswordVerify(email.trim(), code);
      setStep("password");
    } else {
      await resetPasswordConfirm(email.trim(), code, password, confirmation);
      setStep("complete");
    }
  });

  const primaryLabel = { email: "Send reset code", code: "Verify code", password: "Reset password" };
  const valid = { email: email.trim().length > 0, code: /^\d{6}$/.test(code), password: password.length > 0 && password === confirmation };
  const instructions = {
    email: "Enter the email address associated with your account.",
    code: "If the address is registered, you’ll receive a six-digit code by email.",
    password: "Enter and confirm your new password.",
    complete: "Your password has been reset. You can now log in.",
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={[formStyles.page, { width: "100%", maxWidth: 490, alignSelf: "center", paddingTop: 56 }]}>
      <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Reset password</Text>
      <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[formStyles.body, { color: colors.textMuted }]}>{instructions[step]}</Text>
        {step === "email" && <FormField label="Email" keyboardType="email-address" autoComplete="email" autoCapitalize="none" value={email} onChangeText={setEmail} />}
        {step === "code" && <FormField label="Reset code" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} />}
        {step === "password" && (
          <>
            <FormField label="New password" secureTextEntry autoComplete="new-password" value={password} onChangeText={setPassword} />
            <FormField label="Confirm password" secureTextEntry autoComplete="new-password" value={confirmation} onChangeText={setConfirmation} />
            {confirmation && password !== confirmation ? <Text style={formStyles.error}>Passwords do not match.</Text> : null}
          </>
        )}
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {step !== "complete" && <FormButton label={submitting ? "Please wait…" : primaryLabel[step]} onPress={submit} disabled={submitting || !valid[step]} />}
        {(step === "code" || step === "password") && (
          <View style={formStyles.row}>
            <FormButton label="Send a new code" secondary disabled={submitting} onPress={() => run(requestCode)} />
            <FormButton label="Change email" secondary disabled={submitting} onPress={() => { setStep("email"); setError(""); }} />
          </View>
        )}
        <FormButton label={step === "complete" ? "Log in" : "Back to login"} secondary={step !== "complete"} onPress={() => router.replace("/Login")} disabled={submitting} />
      </View>
    </ScrollView>
  );
}
