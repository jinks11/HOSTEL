import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "../contexts/ThemeContext";
import {
  createCaretakerAnnouncement, createCaretakerFault, getApiError, getCaretakerAnnouncements, getCaretakerDashboard,
  getCaretakerApplications, getCaretakerMaintenance, getManagedHostel, recommendCaretakerApplication, updateCaretakerMaintenance,
} from "../lib/api";
import { FormButton, FormField, formStyles } from "./FormControls";
import ResponsiveShell from "./ResponsiveShell";

const emptyFault = { location: "", description: "", priority: "low" };

const screens = {
  applications: "Applications",
  tenants: "Tenants",
  maintenance: "Maintenance",
  announcements: "Announcements",
};

const loaders = {
  applications: getCaretakerApplications,
  tenants: getManagedHostel,
  maintenance: getCaretakerMaintenance,
  announcements: getCaretakerAnnouncements,
};

export default function CaretakerScreen({ section = "dashboard" }) {
  const router = useRouter();
  const { hostelId } = useLocalSearchParams();
  const { colors } = useTheme();
  const [dashboard, setDashboard] = useState(null);
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [notes, setNotes] = useState({});
  const [fault, setFault] = useState(emptyFault);
  const [notice, setNotice] = useState("");
  const [openApplication, setOpenApplication] = useState(null);
  const [reason, setReason] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await getCaretakerDashboard();
      setDashboard(data);
      const requested = Number(hostelId);
      setSelected((current) => data.hostels.find((hostel) => hostel.id === (requested || current))?.id ?? data.hostels[0]?.id ?? null);
    } catch (failure) {
      setError(getApiError(failure, "Could not load the caretaker dashboard."));
    } finally {
      setLoading(false);
    }
  }, [hostelId]);

  useFocusEffect(useCallback(() => { loadDashboard(); }, [loadDashboard]));

  const loadSection = useCallback(async () => {
    if (!selected || !loaders[section]) return null;
    const { data } = await loaders[section](selected);
    return data;
  }, [selected, section]);

  useEffect(() => {
    let active = true;
    setDetails(null);
    setOpenApplication(null);
    setReason("");
    setNotes({});
    setFault(emptyFault);
    setNotice("");
    loadSection()
      .then((data) => { if (active) setDetails(data); })
      .catch((failure) => { if (active) setError(getApiError(failure, "Could not load this hostel.")); });
    return () => { active = false; };
  }, [loadSection, dashboard]);

  const save = async (action, reset) => {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await action();
      reset?.();
      setDetails(await loadSection());
    } catch (failure) {
      setError(getApiError(failure, "Could not save your changes."));
    } finally {
      setWorking(false);
    }
  };

  const openAssignments = (id) => router.push({ pathname: "/RoomAssignments", params: { hostelId: id, caretaker: "1" } });
  const card = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const heading = [formStyles.heading, { color: colors.textDark }];
  const body = [formStyles.body, { color: colors.textMuted }];
  const assignedBeds = new Map(details?.rooms?.flatMap((room) =>
    room.beds.map((bed) => [bed.id, `Room ${room.label} / Bed ${bed.label}`]),
  ));

  return (
    <ResponsiveShell userType="admin">
      <ScrollView contentContainerStyle={formStyles.page} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>
          {screens[section] ?? "Caretaker dashboard"}
        </Text>
        {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
        {error && <FormButton label="Retry" secondary onPress={loadDashboard} disabled={working} />}
        {loading && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading caretaker dashboard" />}
        {!loading && dashboard?.hostels.length === 0 && (
          <Text style={body}>You have no assigned hostels. Ask a property owner to grant caretaker access to your account.</Text>
        )}

        {!loading && section === "dashboard" && dashboard?.hostels.length > 0 && (
          <>
            <View style={card}>
              <Text style={heading}>Overview</Text>
              <Text style={body}>{dashboard.tenants} paid bookings / {dashboard.rooms} configured rooms</Text>
              <FormButton label="View room occupancy" secondary onPress={() => router.push("/(admin)/Rooms")} />
              <Text style={body}>{dashboard.pending_applications} pending applications / {dashboard.active_maintenance} active maintenance reports</Text>
            </View>
            {dashboard.hostels.map((hostel) => (
              <View key={hostel.id} style={card}>
                <Text style={heading}>{hostel.name}</Text>
                {hostel.location ? <Text style={body}>{hostel.location}</Text> : null}
                <Text style={body}>{hostel.paid} paid bookings / {hostel.total_beds} beds of capacity</Text>
                <View style={formStyles.row}>
                  <FormButton label="Manage rooms and beds" onPress={() => openAssignments(hostel.id)} />
                  <FormButton label="Review applications" secondary onPress={() => router.push({
                    pathname: "/(admin)/CaretakerApplications", params: { hostelId: hostel.id },
                  })} />
                  <FormButton label="Report a fault" secondary onPress={() => router.push({
                    pathname: "/(admin)/CaretakerMaintenance", params: { hostelId: hostel.id },
                  })} />
                </View>
              </View>
            ))}
          </>
        )}

        {!loading && section !== "dashboard" && dashboard?.hostels.length > 0 && (
          <>
            <View style={formStyles.row}>
              {dashboard.hostels.map(({ id, name }) => (
                <FormButton key={id} label={name} secondary={id !== selected} disabled={working}
                  onPress={() => { setError(""); setSelected(id); setTitle(""); setMessage(""); }} />
              ))}
            </View>
            {!details && !error && <ActivityIndicator color={colors.primary} accessibilityLabel="Loading hostel details" />}
            {details && section === "tenants" && (
              <FormButton label="Manage room assignments" onPress={() => openAssignments(selected)} />
            )}
            {section === "applications" && Array.isArray(details) && details.map((application) => {
              const expanded = openApplication === application.id;
              const saved = application.recommendations.find((item) => item.is_yours);
              return (
                <View key={application.id} style={card}>
                  <Text style={heading}>{application.applicant_name || application.applicant_email}</Text>
                  <Text style={body}>{application.status_display} ? Applied {new Date(application.created_at).toLocaleDateString()}</Text>
                  {saved && (
                    <Text style={body}>Your recommendation ? {saved.recommendation === "approve" ? "Approve" : "Reject"}</Text>
                  )}
                  <FormButton label={expanded ? "Close application" : "Open application"} secondary disabled={working}
                    onPress={() => {
                      setOpenApplication(expanded ? null : application.id);
                      setReason(saved?.reason ?? "");
                    }} />
                  {expanded && (
                    <>
                      <Text style={body}>{application.applicant_email}</Text>
                      {application.university ? <Text style={body}>{application.university}</Text> : null}
                      {application.study_program ? <Text style={body}>{application.study_program}</Text> : null}
                      {application.status === "PENDING" ? (
                        <>
                          <FormField label="Reason for the landlord (optional)" value={reason}
                            onChangeText={setReason} multiline maxLength={2000} editable={!working} />
                          <View style={formStyles.row}>
                            {["approve", "reject"].map((decision) => (
                              <FormButton key={decision}
                                label={decision === "approve" ? "Recommend approval" : "Recommend rejection"}
                                secondary={decision === "reject"} disabled={working}
                                onPress={() => save(
                                  () => recommendCaretakerApplication(application.id, decision, reason.trim()),
                                  () => setNotice("Recommendation saved for the landlord."),
                                )} />
                            ))}
                          </View>
                        </>
                      ) : (
                        saved?.reason ? <Text style={body}>{saved.reason}</Text> : null
                      )}
                    </>
                  )}
                </View>
              );
            })}
            {section === "applications" && details?.length === 0 && <Text style={body}>No applications for this hostel.</Text>}

            {section === "tenants" && details?.tenants.map((tenant) => (
              <View key={tenant.id} style={card}>
                <Text style={heading}>{tenant.name}</Text>
                <Text style={body}>{assignedBeds.get(tenant.bedspace_id) ?? "Awaiting a bed assignment"}</Text>
              </View>
            ))}
            {section === "tenants" && details?.tenants.length === 0 && <Text style={body}>No paid bookings.</Text>}

            {section === "maintenance" && Array.isArray(details) && (
              <View style={card}>
                <Text style={heading}>Report a fault</Text>
                <FormField label="Location" placeholder="For example, first-floor bathroom" maxLength={255} value={fault.location}
                  onChangeText={(location) => setFault((current) => ({ ...current, location }))} editable={!working} />
                <FormField label="Description" multiline maxLength={4000} value={fault.description}
                  onChangeText={(description) => setFault((current) => ({ ...current, description }))} editable={!working} />
                <Text style={body}>Priority</Text>
                <View style={formStyles.row}>
                  {["low", "medium", "high"].map((priority) => (
                    <FormButton key={priority} label={priority[0].toUpperCase() + priority.slice(1)}
                      secondary={fault.priority !== priority} disabled={working}
                      onPress={() => setFault((current) => ({ ...current, priority }))} />
                  ))}
                </View>
                <FormButton label={working ? "Saving..." : "Submit fault report"}
                  disabled={working || !fault.location.trim() || !fault.description.trim()}
                  onPress={() => save(() => createCaretakerFault(selected, {
                    location: fault.location.trim(), description: fault.description.trim(), priority: fault.priority,
                  }), () => { setFault(emptyFault); setNotice("Fault report submitted."); })} />
              </View>
            )}

            {section === "maintenance" && Array.isArray(details) && details.map((report) => (
              <View key={report.id} style={card}>
                <Text style={heading}>{report.location}</Text>
                <Text style={body}>{report.description}</Text>
                <Text style={body}>{report.priority} priority / {report.status.replaceAll("_", " ")}</Text>
                {report.landlord_note && <Text style={body}>{report.landlord_note}</Text>}
                {report.status !== "resolved" && (
                  <>
                    <FormField label="Update note (optional)" value={notes[report.id] ?? ""}
                      onChangeText={(note) => setNotes((previous) => ({ ...previous, [report.id]: note }))} multiline maxLength={2000} />
                    <FormButton label={report.status === "pending" ? "Start work" : "Mark resolved"} disabled={working}
                      onPress={() => save(() => updateCaretakerMaintenance(selected, report.id, {
                        status: report.status === "pending" ? "in_progress" : "resolved",
                        ...(notes[report.id] ? { note: notes[report.id] } : {}),
                      }), () => setNotes((previous) => ({ ...previous, [report.id]: "" })))} />
                  </>
                )}
              </View>
            ))}
            {section === "maintenance" && details?.length === 0 && <Text style={body}>No property-linked maintenance reports.</Text>}

            {section === "announcements" && Array.isArray(details) && (
              <>
                <View style={card}>
                  <Text style={heading}>New resident announcement</Text>
                  <FormField label="Title" value={title} onChangeText={setTitle} maxLength={120} editable={!working} />
                  <FormField label="Message" value={message} onChangeText={setMessage} maxLength={1500} multiline editable={!working} />
                  <FormButton label="Publish to residents" disabled={working || !title.trim() || !message.trim()}
                    onPress={() => save(() => createCaretakerAnnouncement(selected, {
                      title: title.trim(), message: message.trim(),
                    }), () => { setTitle(""); setMessage(""); })} />
                </View>
                {details.map((item) => (
                  <View key={item.id} style={card}>
                    <Text style={heading}>{item.title}</Text>
                    <Text style={body}>{item.message}</Text>
                    <Text style={body}>{new Date(item.created_at).toLocaleDateString()}</Text>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </ResponsiveShell>
  );
}
