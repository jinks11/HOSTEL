import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useApplicationHostel } from "../../components/useApplicationHostel";
import { useTheme } from "../../contexts/ThemeContext";
import { createApplication, getApiError } from "../../lib/api";

export default function ApplicationSubmitted() {
  const { hostelId } = useLocalSearchParams();
  return <ApplicationReview key={String(hostelId)} hostelId={hostelId} />;
}

function ApplicationReview({ hostelId }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [submitting, setSubmitting] = useState(false);
  const [application, setApplication] = useState(null);
  const [submissionError, setSubmissionError] = useState("");
  const { hostel, error, loading } = useApplicationHostel(hostelId, !submitting && !application);
  const available = hostel?.available_bedspaces ?? 0;
  const canSubmit = Boolean(hostel && !error && !loading && available > 0 && !submitting);
  const viewApplications = () => router.replace("/(tenant)/Applications");

  const submit = async () => {
    if (!canSubmit || application) return;
    setSubmitting(true);
    setSubmissionError("");
    try {
      const { data } = await createApplication({ block: hostel.id });
      setApplication(data);
    } catch (failure) {
      setSubmissionError(getApiError(failure, "Could not submit your application. You can check My applications before trying again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveShell userType="tenant">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>
          {application ? "Application submitted" : "Review your application"}
        </Text>
        {loading && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading hostel" />}
        {error || submissionError ? (
          <Text accessibilityRole="alert" style={formStyles.error}>{error || submissionError}</Text>
        ) : null}
        {hostel && (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[formStyles.heading, { color: colors.textDark }]}>{hostel.name}</Text>
            <Text style={[formStyles.body, { color: colors.textMuted }]}>{hostel.location}</Text>
            {application ? (
              <Text accessibilityLiveRegion="polite" style={[formStyles.body, { color: colors.textDark }]}>
                Application #{application.id} is awaiting landlord review.
              </Text>
            ) : (
              <>
                <Text accessibilityLiveRegion="polite" style={[formStyles.body, { color: colors.textDark }]}>
                  {available > 0 ? available + " bedspaces available" : "There are no bookable bedspaces right now."}
                </Text>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>
                  Submitting sends your application to the landlord for review.
                </Text>
                <FormButton label={submitting ? "Submitting?" : "Submit application"} onPress={submit} disabled={!canSubmit} loading={submitting} />
              </>
            )}
          </View>
        )}
        <View style={formStyles.row}>
          {(application || submissionError) && <FormButton label="My applications" onPress={viewApplications} />}
          <FormButton secondary label="Back to search" disabled={submitting}
            onPress={() => router.replace("/(tenant)/Search")} />
        </View>
      </ScrollView>
    </ResponsiveShell>
  );
}
