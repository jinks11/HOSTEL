import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useApplicationHostel } from "../../components/useApplicationHostel";
import { useTheme } from "../../contexts/ThemeContext";

export default function ApplicationType() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const { hostel, error, loading } = useApplicationHostel(id);
  const available = hostel?.available_bedspaces ?? 0;

  return (
    <ResponsiveShell userType="tenant">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Apply for a bedspace</Text>
        {loading && <ActivityIndicator accessibilityLabel="Loading hostel" color={colors.primary} />}
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {hostel && (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[formStyles.heading, { color: colors.textDark }]}>{hostel.name}</Text>
            <Text style={[formStyles.body, { color: colors.textMuted }]}>{hostel.location}</Text>
            <Text accessibilityLiveRegion="polite" style={[formStyles.body, { color: colors.textDark }]}>
              {available > 0 ? available + " bedspaces available" : "There are no bookable bedspaces right now."}
            </Text>
            <View style={formStyles.row}>
              <FormButton label="Apply individually" disabled={Boolean(error) || available < 1}
                onPress={() => router.push({ pathname: "/(tenant)/Applicationsubmitted", params: { hostelId: hostel.id } })} />
              <FormButton secondary label="Apply as a group" disabled={Boolean(error) || available < 1}
                onPress={() => router.push({ pathname: "/(tenant)/Groupsearch", params: { hostelId: hostel.id } })} />
            </View>
          </View>
        )}
        <FormButton label="Back to search" secondary onPress={() => router.replace("/(tenant)/Search")} />
      </ScrollView>
    </ResponsiveShell>
  );
}
