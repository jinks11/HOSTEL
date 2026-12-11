import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { useTheme } from "../../contexts/ThemeContext";
import { getApiError, getCaretakerOccupancy } from "../../lib/api";

export default function Rooms() {
  const { colors } = useTheme();
  const router = useRouter();
  const [hostels, setHostels] = useState(null);
  const [error, setError] = useState("");
  const focus = useRef(null);
  const request = useRef(null);

  const load = useCallback(async (currentFocus, isVisible = () => true) => {
    if (!currentFocus || request.current === currentFocus) return;
    request.current = currentFocus;
    try {
      const { data } = await getCaretakerOccupancy();
      if (focus.current !== currentFocus || !isVisible()) return;
      setHostels(data);
      setError("");
    } catch (failure) {
      if (focus.current === currentFocus && isVisible()) setError(getApiError(failure, "Could not refresh room occupancy."));
    } finally {
      if (request.current === currentFocus) request.current = null;
    }
  }, []);

  useFocusEffect(useCallback(() => {
    const current = {};
    focus.current = current;
    load(current);
    return () => { focus.current = null; };
  }, [load]));
  useAvailabilityRefresh((isVisible) => load(focus.current, isVisible));

  const body = [formStyles.body, { color: colors.textMuted }];
  const heading = [formStyles.heading, { color: colors.textDark }];

  return (
    <ResponsiveShell userType="admin">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Room occupancy</Text>
        {error ? (
          <View style={formStyles.row}>
            <Text accessibilityRole="alert" style={formStyles.error}>
              {hostels ? "Showing last reported counts. " + error : error}
            </Text>
            <FormButton label="Retry" secondary onPress={() => load(focus.current)} />
          </View>
        ) : hostels === null ? (
          <ActivityIndicator color={colors.primary} accessibilityLabel="Loading room occupancy" />
        ) : null}
        {hostels?.length === 0 && <Text style={body}>You have no hostels assigned to manage.</Text>}
        {hostels?.map((hostel) => (
          <View key={hostel.id} style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text accessibilityRole="header" style={heading}>{hostel.name}</Text>
            {hostel.location ? <Text style={body}>{hostel.location}</Text> : null}
            <Text style={body}>
              {hostel.available_bedspaces} open for booking ? {hostel.held_bedspaces} held ? {hostel.paid_bookings} paid
            </Text>
            {hostel.rooms.length === 0 && <Text style={body}>No rooms configured.</Text>}
            {hostel.rooms.map((room) => (
              <View key={room.id} style={formStyles.row}>
                <Text style={heading}>Room {room.label}</Text>
                <Text style={body}>
                  {room.configured_beds
                    ? room.occupied_beds + " of " + room.configured_beds + " occupied ? " + room.vacant_beds + " vacant"
                    : "No beds configured"}
                </Text>
              </View>
            ))}
            <FormButton secondary label="View beds and assignments" onPress={() => router.push({
              pathname: "/RoomAssignments", params: { hostelId: hostel.id, caretaker: "1" },
            })} />
          </View>
        ))}
      </ScrollView>
    </ResponsiveShell>
  );
}
