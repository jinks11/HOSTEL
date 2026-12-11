import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, FormField, formStyles } from "../../components/FormControls";
import { SafeAreaView } from "react-native-safe-area-context";
import HeaderBack from "../../components/HeaderBack";
import { useTheme } from "../../contexts/ThemeContext";
import { createGroupApplication, getApiError, getGroupApplications, getHostelBlock } from "../../services/api";

export default function GroupSearch() {
  const { hostelId } = useLocalSearchParams();
  const { colors } = useTheme();
  const router = useRouter();
  const [invitation, setInvitation] = useState("");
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

  const openInvite = () => {
    const id = invitation.trim().match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0];
    if (id) openGroup(id);
    else setError("Paste a valid invitation link.");
  };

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
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <HeaderBack onPress={() => router.canGoBack() ? router.back() : router.replace("/(tenant)/Home")} />
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Group applications</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        <FormField label="Invitation link" value={invitation} onChangeText={setInvitation} autoCapitalize="none" />
        <FormButton label="Open invitation" secondary onPress={openInvite} disabled={!invitation.trim()} />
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
    </SafeAreaView>
  );
}
