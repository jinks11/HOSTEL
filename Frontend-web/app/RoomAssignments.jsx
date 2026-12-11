import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useAvailabilityRefresh } from "../components/useForegroundRefresh";
import { FormButton, FormField, formStyles } from "../components/FormControls";
import DatePickerField from "../components/DatePickerField";
import CaretakerAccess from "../components/CaretakerAccess";
import ResponsiveShell from "../components/ResponsiveShell";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import {
  addManagedBed, createManagedRoom, deleteManagedBed, deleteManagedRoom, getApiError,
  getManagedHostel, getManagedHostels, recordManagedMoveOut, recordManagedRenewal, setManagedBedAssignment,
  updateHostelBlock,
} from "../lib/api";
import { showConfirm } from "../lib/dialogs";

export default function RoomAssignments() {
  const { hostelId, caretaker } = useLocalSearchParams();
  const { user, loadingAuth } = useAuth();
  const { colors } = useTheme();
  const router = useRouter();
  const [hostels, setHostels] = useState([]);
  const [hostel, setHostel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [capacityDraft, setCapacityDraft] = useState(null);
  const [roomLabel, setRoomLabel] = useState("");
  const [bedCount, setBedCount] = useState("1");
  const [newBed, setNewBed] = useState(null);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [renewal, setRenewal] = useState(null);
  const landlord = user?.role === "SuperAdmin";
  const card = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const body = [formStyles.body, { color: colors.textMuted }];
  const heading = [formStyles.heading, { color: colors.textDark }];

  const load = useCallback(async (isCurrent = () => true) => {
    if (hostelId) {
      const { data } = await getManagedHostel(hostelId);
      if (isCurrent()) setHostel(data);
    } else {
      const { data } = await getManagedHostels();
      if (isCurrent()) {
        setHostels(data);
        setHostel(null);
      }
    }
  }, [hostelId]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await load();
    } catch (failure) {
      setError(getApiError(failure, "Could not load room assignments."));
    } finally {
      setLoading(false);
    }
  }, [load]);

  useFocusEffect(useCallback(() => {
    setHostel(null);
    setCapacityDraft(null);
    setSelectedTenant(null);
    setNewBed(null);
    setRenewal(null);
    if (user) reload();
  }, [reload, user]));
  useAvailabilityRefresh(load, Boolean(user && hostelId) && !loading && !saving);

  const save = async (action, reset) => {
    setSaving(true);
    setError("");
    try {
      await action();
      reset?.();
      await load();
    } catch (failure) {
      setError(getApiError(failure, "Could not save the change."));
    } finally {
      setSaving(false);
    }
  };

  const confirmRemoval = (label, action) => {
    showConfirm("Remove from layout?", label, () => save(action), {
      confirmText: "Remove", cancelText: "Cancel", destructive: true,
    });
  };

  const confirmMoveOut = (item) => {
    showConfirm("Record move-out?", item.name + " will leave the active tenant list and one bedspace will become available.", () =>
      save(() => recordManagedMoveOut(hostel.id, item.id), () => {
        setSelectedTenant(null);
        setRenewal(null);
      }), { confirmText: "Record move-out", cancelText: "Cancel", destructive: true });
  };

  const confirmRenewal = (item) => {
    showConfirm("Offer a renewal?", "The tenant will review the dates, terms and rent before signing.", () =>
      save(() => recordManagedRenewal(hostel.id, item.id, {
        start_date: item.contract_end_date,
        end_date: renewal.endDate,
        terms: renewal.terms.trim(),
      }), () => setRenewal(null)), { confirmText: "Offer renewal", cancelText: "Cancel" });
  };

  if (!loadingAuth && !user) return <Redirect href="/Login" />;

  const beds = hostel?.rooms.flatMap((room) =>
    room.beds.map((bed) => ({ ...bed, room: room.label })),
  ) ?? [];
  const tenant = hostel?.tenants.find((item) => item.id === selectedTenant);
  const occupiedBy = new Map(hostel?.tenants.map((item) => [item.id, item.name]));
  const requestedBeds = Number(bedCount);
  const occupied = hostel?.occupied_bedspaces ?? 0;
  const pending = (hostel?.outstanding_offers ?? 0) + (hostel?.signed_awaiting_payment ?? 0);
  const capacityUpdate = {};
  let capacityValid = false;
  if (capacityDraft && hostel) {
    const rooms = Number(capacityDraft.rooms);
    const bedspaces = Number(capacityDraft.bedspaces);
    if (rooms !== capacityDraft.originalRooms) capacityUpdate.room_count = rooms;
    if (bedspaces !== capacityDraft.originalBedspaces) capacityUpdate.total_bedspaces = bedspaces;
    capacityValid = /^\d+$/.test(capacityDraft.rooms) && /^\d+$/.test(capacityDraft.bedspaces)
      && Number.isSafeInteger(rooms) && Number.isSafeInteger(bedspaces)
      && rooms >= hostel.rooms.length && bedspaces >= Math.max(beds.length, occupied + pending)
      && Object.keys(capacityUpdate).length > 0;
  }

  return (
    <ResponsiveShell userType={caretaker === "1" ? "admin" : landlord ? "super_admin" : "tenant"}>
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <View style={formStyles.row}>
          <FormButton secondary label="Back" onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace(caretaker === "1" ? "/(admin)/AdminHome" : landlord ? "/(super_admin)/Hostels" : "/(tenant)/Profile");
          }} />
          {hostelId && (
            <FormButton secondary label="All managed hostels" onPress={() => router.push({
              pathname: "/RoomAssignments", params: caretaker === "1" ? { caretaker } : undefined,
            })} />
          )}
        </View>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>
          {hostel ? `${hostel.name}: Rooms and beds` : "Rooms and beds"}
        </Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {(loadingAuth || loading) && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading rooms" />}
        {!loading && !hostelId && (
          hostels.length ? hostels.map((item) => (
            <FormButton key={item.id} secondary label={item.name}
              onPress={() => router.push({ pathname: "/RoomAssignments", params: { hostelId: item.id, ...(caretaker === "1" ? { caretaker } : {}) } })} />
          )) : !error && <Text style={body}>You have no hostels assigned to manage.</Text>
        )}
        {!loading && hostel && (
          <>
            <View style={card}>
              <Text style={heading}>Bedspace availability</Text>
              <Text accessibilityLiveRegion="polite" style={body}>
                {hostel.available_bedspaces} open for booking ? {pending} held ? {occupied} paid
              </Text>
              <Text style={body}>{hostel.rooms.length} of {hostel.room_limit} rooms configured ? {beds.length} of {hostel.bed_limit} beds configured</Text>
              {capacityDraft ? (
                <>
                  <FormField label="Room limit" keyboardType="number-pad" value={capacityDraft.rooms} editable={!saving}
                    onChangeText={(rooms) => setCapacityDraft((draft) => ({ ...draft, rooms }))} />
                  <FormField label="Total bookable bedspaces" keyboardType="number-pad" value={capacityDraft.bedspaces} editable={!saving}
                    onChangeText={(bedspaces) => setCapacityDraft((draft) => ({ ...draft, bedspaces }))} />
                  <Text style={body}>Capacity must cover the configured beds, paid bookings, and active holds.</Text>
                  <View style={formStyles.row}>
                    <FormButton label="Save capacity" disabled={saving || !capacityValid}
                      onPress={() => save(() => updateHostelBlock(hostel.id, capacityUpdate), () => setCapacityDraft(null))} />
                    <FormButton secondary label="Cancel" disabled={saving} onPress={() => setCapacityDraft(null)} />
                  </View>
                </>
              ) : hostel.can_manage_capacity && (
                <FormButton secondary label="Edit booking capacity" disabled={saving} onPress={() => setCapacityDraft({
                  rooms: String(hostel.room_limit),
                  bedspaces: String(hostel.bed_limit),
                  originalRooms: hostel.room_limit,
                  originalBedspaces: hostel.bed_limit,
                })} />
              )}
            </View>

            <View style={card}>
              <Text style={heading}>Paid tenants</Text>
              {hostel.tenants.length === 0 && <Text style={body}>Paid tenants will appear here when their booking is confirmed.</Text>}
              {hostel.tenants.map((item) => {
                const currentBed = beds.find((bed) => bed.id === item.bedspace_id);
                const selected = selectedTenant === item.id;
                return (
                  <View key={item.id}>
                    <View style={formStyles.row}>
                      <Text style={body}>
                        {item.name} / {currentBed ? `Room ${currentBed.room}, bed ${currentBed.label}` : "Unassigned"}
                      </Text>
                      {item.contract_end_date && <Text style={body}>Term ends {item.contract_end_date}</Text>}
                      <FormButton secondary={!selected} disabled={saving}
                        label={selected ? "Cancel selection" : currentBed ? "Move tenant" : "Choose a bed"}
                        onPress={() => setSelectedTenant(selected ? null : item.id)} />
                      {currentBed && (
                        <FormButton secondary disabled={saving} label="Unassign"
                          onPress={() => save(() => setManagedBedAssignment(hostel.id, item.id, null), () => setSelectedTenant(null))} />
                      )}
                      <FormButton secondary disabled={saving} label="Record move-out" onPress={() => confirmMoveOut(item)} />
                      {item.can_renew && renewal?.tenantId !== item.id && (
                        <FormButton secondary disabled={saving} label="Renew contract"
                          onPress={() => setRenewal({ tenantId: item.id, endDate: "", terms: "" })} />
                      )}
                    </View>
                    {item.renewals?.map((record) => (
                      <View key={record.id}>
                        <Text style={heading}>Renewal {record.start_date} to {record.end_date}</Text>
                        <Text style={body}>{record.terms}</Text>
                        <Text style={{ color: colors.textDark }}>{record.paid_at ? "Paid" : record.status}{record.amount != null ? ` · ZMW ${record.amount}` : ""}</Text>
                      </View>
                    ))}
                    {renewal?.tenantId === item.id && (
                      <View style={card}>
                        <Text style={heading}>Renewal for {item.name}</Text>
                        <Text style={body}>Starts {item.contract_end_date}</Text>
                        <Text style={body}>New end date</Text>
                        <DatePickerField accessibilityLabel="New end date" value={renewal.endDate} outputFormat="YYYY-MM-DD"
                          onChange={(endDate) => setRenewal({ ...renewal, endDate })} />
                        <FormField label="Proposed renewal terms" value={renewal.terms} maxLength={10000} multiline editable={!saving}
                          onChangeText={(terms) => setRenewal({ ...renewal, terms })} />
                        <View style={formStyles.row}>
                          <FormButton label="Offer renewal" disabled={saving || renewal.endDate <= item.contract_end_date || !renewal.terms.trim()}
                            onPress={() => confirmRenewal(item)} />
                          <FormButton secondary label="Cancel" disabled={saving} onPress={() => setRenewal(null)} />
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>

            {tenant && <Text accessibilityLiveRegion="polite" style={heading}>Choose an available bed below for {tenant.name}.</Text>}
            {hostel.rooms.map((room) => (
              <View key={room.id} style={card}>
                <Text style={heading}>Room {room.label}</Text>
                <Text style={body}>
                  {room.beds.filter((bed) => bed.application_id != null).length} of {room.beds.length} beds assigned
                </Text>
                {room.beds.map((bed) => (
                  <View key={bed.id} style={formStyles.row}>
                    <Text style={body}>Bed {bed.label} / {occupiedBy.get(bed.application_id) ?? "Unassigned"}</Text>
                    {!bed.application_id && (tenant ? (
                      <FormButton disabled={saving} label={`Assign bed ${bed.label}`}
                        onPress={() => save(() => setManagedBedAssignment(hostel.id, tenant.id, bed.id), () => setSelectedTenant(null))} />
                    ) : (
                      <FormButton secondary disabled={saving} label={`Remove bed ${bed.label}`}
                        onPress={() => confirmRemoval(`Remove bed ${bed.label} from room ${room.label}?`, () => deleteManagedBed(hostel.id, bed.id))} />
                    ))}
                  </View>
                ))}
                {newBed?.roomId === room.id ? (
                  <View style={formStyles.row}>
                    <FormField label="Bed label" value={newBed.label}
                      onChangeText={(label) => setNewBed({ roomId: room.id, label })} maxLength={60} editable={!saving} />
                    <FormButton disabled={saving || !newBed.label.trim()} label="Save bed"
                      onPress={() => save(() => addManagedBed(hostel.id, room.id, newBed.label.trim()), () => setNewBed(null))} />
                    <FormButton secondary disabled={saving} label="Cancel" onPress={() => setNewBed(null)} />
                  </View>
                ) : (
                  <View style={formStyles.row}>
                    {beds.length < hostel.bed_limit && (
                      <FormButton secondary disabled={saving} label="Add bed" onPress={() => setNewBed({ roomId: room.id, label: "" })} />
                    )}
                    {!room.beds.some((bed) => bed.application_id) && (
                      <FormButton secondary disabled={saving} label="Remove room"
                        onPress={() => confirmRemoval(`Remove room ${room.label} and its beds?`, () => deleteManagedRoom(hostel.id, room.id))} />
                    )}
                  </View>
                )}
              </View>
            ))}

            {hostel.rooms.length < hostel.room_limit && beds.length < hostel.bed_limit && (
              <View style={card}>
                <Text style={heading}>Add a room</Text>
                <FormField label="Room label" value={roomLabel} onChangeText={setRoomLabel} maxLength={60} editable={!saving} />
                <FormField label="Number of beds" value={bedCount} onChangeText={setBedCount} keyboardType="number-pad" editable={!saving} />
                <FormButton label="Add room"
                  disabled={saving || !roomLabel.trim() || !Number.isInteger(requestedBeds) || requestedBeds < 1 || requestedBeds > hostel.bed_limit - beds.length}
                  onPress={() => save(
                    () => createManagedRoom(hostel.id, { label: roomLabel.trim(), bed_count: requestedBeds }),
                    () => { setRoomLabel(""); setBedCount("1"); },
                  )} />
              </View>
            )}
            {hostel.room_limit === 0 && <Text style={body}>Set a room limit before adding rooms.</Text>}

            {hostel.can_manage_caretaker && (
              <CaretakerAccess key={hostel.id} hostelId={hostel.id} initialEmail={hostel.caretaker_email} />
            )}
          </>
        )}
        {!loading && error && !hostel && <FormButton secondary label="Retry" onPress={reload} />}
      </ScrollView>
    </ResponsiveShell>
  );
}
