import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Share, Text, View } from "react-native";
import * as Linking from "expo-linking";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import { SafeAreaView } from "react-native-safe-area-context";
import HeaderBack from "../../components/HeaderBack";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getGroupApplication, updateGroupApplication } from "../../services/api";

export default function GroupConfirmationPage() {
  const { groupId } = useLocalSearchParams();
  const { user, loadingAuth } = useAuth();
  const { colors } = useTheme();
  const router = useRouter();
  const [group, setGroup] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const { data } = await getGroupApplication(groupId);
      setGroup(data);
    } catch (failure) {
      setGroup(null);
      setError(getApiError(failure, "Could not load this group invitation."));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(useCallback(() => {
    if (user && groupId) load();
  }, [groupId, user, load]));

  const update = async (action) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await updateGroupApplication(groupId, action);
      setGroup(data);
    } catch (failure) {
      setError(getApiError(failure, "Could not update this group."));
    } finally {
      setBusy(false);
    }
  };

  const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, "");
  const invite = group && (webUrl
    ? `${webUrl}/Groupconfirmationpage?groupId=${group.id}`
    : Linking.createURL("Groupconfirmationpage", { queryParams: { groupId: group.id } }));
  const shareInvite = async () => {
    try {
      await Share.share({ message: invite });
    } catch {
      setError("Could not share the invitation. Copy the link above.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <HeaderBack onPress={() => router.canGoBack() ? router.back() : router.replace("/(tenant)/Home")} />
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Group application</Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {(!groupId && !loadingAuth) && <FormButton label="View your groups" onPress={() => router.replace("/(tenant)/Groupsearch")} />}
        {groupId && !loadingAuth && !user && (
          <FormButton label="Log in to open invitation" onPress={() => router.replace({ pathname: "/(auth)/Login", params: { groupId } })} />
        )}
        {groupId && (loadingAuth || (user && loading)) ? <ActivityIndicator color={colors.primary} /> : null}
        {group && user && !loading && (
          <View style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[formStyles.heading, { color: colors.textDark }]}>{group.hostel_name}</Text>
            <Text style={[formStyles.body, { color: colors.textMuted }]}>{group.member_count} {group.member_count === 1 ? "student has" : "students have"} joined.</Text>
            {group.submitted_at ? (
              <>
                <Text style={[formStyles.body, { color: colors.textDark }]}>The group has submitted its applications.</Text>
                {group.has_joined && <FormButton label="View my applications" onPress={() => router.replace("/(tenant)/Applications")} />}
              </>
            ) : group.is_organizer ? (
              <>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>Share this link, then submit once the students you expect have joined. Each member will receive an individual application for landlord review.</Text>
                <Text selectable style={[formStyles.body, { color: colors.primary }]}>{invite}</Text>
                <View style={formStyles.row}>
                  <FormButton label="Share invitation" secondary disabled={busy} onPress={shareInvite} />
                  <FormButton label="Refresh" secondary disabled={busy} onPress={load} />
                  <FormButton label="Submit group applications" disabled={busy || group.member_count < 2} onPress={() => update("submit")} />
                </View>
              </>
            ) : group.has_joined ? (
              <>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>You’ve joined. The organizer can now include your application when they submit.</Text>
                <View style={formStyles.row}>
                  <FormButton label="Refresh" secondary disabled={busy} onPress={load} />
                  <FormButton label="Leave group" secondary disabled={busy} onPress={() => update("leave")} />
                </View>
              </>
            ) : (
              <>
                <Text style={[formStyles.body, { color: colors.textMuted }]}>Joining confirms you want to apply to this hostel when the organizer submits the group.</Text>
                <FormButton label="Join group" disabled={busy} onPress={() => update("join")} />
              </>
            )}
          </View>
        )}
        {user && groupId && !loading && !group && <FormButton label="Retry" secondary onPress={load} />}
      </ScrollView>
    </SafeAreaView>
  );
}
