import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";
import { createGroupApplication, getApiError, getGroupApplications, getHostelBlock } from "../../lib/api";

export default function GroupSearch() {
  const { hostelId } = useLocalSearchParams();
  const { colors } = useTheme();
  const router = useRouter();
  const [groups, setGroups] = useState([]);
  const [hostel, setHostel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError("");
    const hostelRequest = hostelId ? getHostelBlock(hostelId) : Promise.resolve(null);
    Promise.all([getGroupApplications(), hostelRequest])
      .then(([list, details]) => {
        if (!active) return;
        setGroups(list.data.results ?? list.data);
        setHostel(details?.data ?? null);
      })
      .catch((failure) => {
        if (active) setError(getApiError(failure, "Could not load your groups."));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hostelId]));

  const openGroup = (groupId) => router.push({ pathname: "/Groupconfirmationpage", params: { groupId } });

  const create = async () => {
    setCreating(true);
    setError("");
    try {
      const { data } = await createGroupApplication(hostel.id);
      openGroup(data.id);
    } catch (failure) {
      setError(getApiError(failure, "Could not create a group."));
    } finally {
      setCreating(false);
    }
  };

  const ownDraft = groups.find((group) => group.block === hostel?.id && group.is_organizer && !group.submitted_at);

  return (
    <ResponsiveShell userType="tenant">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Group applications</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {loading ? <ActivityIndicator color={colors.primary} /> : (
          <>
            {hostel && !ownDraft && (
              <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>{hostel.name}</Text>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>Create a group and share an invitation with the students applying with you.</Text>
                <FormButton label={creating ? "Creating…" : "Create group"} onPress={create} disabled={creating} />
              </View>
            )}
            {groups.map((group) => (
              <View key={group.id} style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[formStyles.heading, { color: colors.textDark }]}>{group.hostel_name}</Text>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>{group.member_count} joined · {group.submitted_at ? "Submitted" : "Awaiting submission"}</Text>
                <FormButton label="Open group" secondary onPress={() => openGroup(group.id)} />
              </View>
            ))}
            {!hostel && !groups.length && !error && (
              <>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>Choose a hostel to start a group application.</Text>
                <FormButton label="Search hostels" onPress={() => router.push("/(tenant)/Search")} />
              </>
            )}
          </>
        )}
      </ScrollView>
    </ResponsiveShell>
  );
}
