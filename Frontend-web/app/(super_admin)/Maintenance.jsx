/**
 * @fileoverview Landlord Maintenance & Damage Reports screen (`/(super_admin)/Maintenance`).
 * Connects directly to `/reports/api/damage-reports/...` so landlords can review tenant
 * repair requests, add notes, start fixes, mark resolved, and soft-delete resolved items.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import {
  getLandlordDamageReports,
  addDamageReportNote,
  startDamageFix,
  resolveDamageReport,
  deleteDamageReport,
} from "../../lib/api";
import { showAlert, showConfirm } from "../../lib/dialogs";

const FILTER_TABS = [
  { key: "ALL", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Resolved" },
];

const PRIORITY_COLORS = {
  high: "#ef4444",
  medium: "#f59e0b",
  low: "#10b981",
};

function getStatusColor(status) {
  switch ((status || "").toLowerCase()) {
    case "pending":
      return "#f59e0b";
    case "in_progress":
      return "#3b82f6";
    case "resolved":
      return "#10b981";
    default:
      return "#6b7280";
  }
}

export default function Maintenance() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [busyId, setBusyId] = useState(null);

  const [noteModal, setNoteModal] = useState({
    visible: false,
    reportId: null,
    note: "",
  });

  const loadReports = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      const res = await getLandlordDamageReports();
      const raw = res?.data?.results || res?.data || [];
      setReports(Array.isArray(raw) ? raw : []);
    } catch (e) {
      console.error("Failed to load damage reports:", e);
      showAlert("Error", "Failed to load maintenance requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const filteredRequests = useMemo(() => {
    if (activeFilter === "ALL") return reports;
    return reports.filter((r) => (r.status || "").toLowerCase() === activeFilter);
  }, [reports, activeFilter]);

  const handleStartFix = async (reportId) => {
    try {
      setBusyId(reportId);
      const res = await startDamageFix(reportId);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? res.data : r))
      );
      showAlert("Updated", "Maintenance report marked as In Progress.");
    } catch (err) {
      showAlert(
        "Error",
        err?.response?.data?.detail || "Could not start work on this report."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleResolve = async (reportId) => {
    try {
      setBusyId(reportId);
      const res = await resolveDamageReport(reportId);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? res.data : r))
      );
      showAlert("Resolved", "Maintenance report marked as Resolved.");
    } catch (err) {
      showAlert(
        "Error",
        err?.response?.data?.detail || "Could not resolve this report."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async () => {
    if (!noteModal.reportId) return;
    try {
      setBusyId(noteModal.reportId);
      const res = await addDamageReportNote(noteModal.reportId, noteModal.note.trim());
      setReports((prev) =>
        prev.map((r) => (r.id === noteModal.reportId ? res.data : r))
      );
      setNoteModal({ visible: false, reportId: null, note: "" });
      showAlert("Saved", "Note added and tenant notified.");
    } catch (err) {
      showAlert(
        "Error",
        err?.response?.data?.detail || "Failed to save note."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteResolved = (reportId) => {
    showConfirm(
      "Archive / Delete Report",
      "Remove this resolved maintenance report from your active list?",
      async () => {
        try {
          setBusyId(reportId);
          await deleteDamageReport(reportId);
          setReports((prev) => prev.filter((r) => r.id !== reportId));
        } catch (err) {
          showAlert(
            "Error",
            err?.response?.data?.detail || "Failed to delete report."
          );
        } finally {
          setBusyId(null);
        }
      },
      { confirmText: "Remove", cancelText: "Cancel", destructive: true }
    );
  };

  const renderRequestCard = ({ item }) => {
    const statusColor = getStatusColor(item.status);
    const priorityColor = PRIORITY_COLORS[item.priority] || "#6b7280";
    const isBusy = busyId === item.id;
    const reportedDate = item.created_at
      ? new Date(item.created_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "N/A";

    return (
      <View
        style={[
          styles.requestCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.requestHeader}>
          <View style={styles.requestInfo}>
            <View style={styles.tenantRow}>
              <Text style={[styles.tenantName, { color: colors.textDark }]}>
                {item.tenant_name || item.tenant_email || "Tenant"}
              </Text>
              <View
                style={[
                  styles.priorityBadge,
                  { backgroundColor: priorityColor + "20" },
                ]}
              >
                <Text style={[styles.priorityText, { color: priorityColor }]}>
                  {(item.priority_display || item.priority || "low").toUpperCase()}
                </Text>
              </View>
            </View>
            <Text style={[styles.locationText, { color: colors.textMuted }]}>
              Location: {item.location || "Not specified"}
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusColor + "20" },
            ]}
          >
            <Text style={[styles.statusText, { color: statusColor }]}>
              {item.status_display || item.status}
            </Text>
          </View>
        </View>

        <Text style={[styles.issueDescription, { color: colors.textDark }]}>
          {item.description}
        </Text>

        {item.landlord_note ? (
          <View
            style={[
              styles.noteBox,
              {
                backgroundColor: colors.inputBackground,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.noteLabel, { color: colors.primary }]}>
              Landlord Note:
            </Text>
            <Text style={[styles.noteText, { color: colors.textDark }]}>
              {item.landlord_note}
            </Text>
          </View>
        ) : null}

        <View style={styles.requestFooter}>
          <View style={styles.dateRow}>
            <Ionicons
              name="calendar-outline"
              size={14}
              color={colors.textMuted}
            />
            <Text style={[styles.dateText, { color: colors.textMuted }]}>
              Reported {reportedDate}
            </Text>
          </View>

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={[
                styles.secondaryBtn,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.inputBackground,
                },
              ]}
              onPress={() =>
                setNoteModal({
                  visible: true,
                  reportId: item.id,
                  note: item.landlord_note || "",
                })
              }
              disabled={isBusy}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.textDark }]}>
                {item.landlord_note ? "Edit Note" : "Add Note"}
              </Text>
            </TouchableOpacity>

            {item.status === "pending" ? (
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: colors.primary }]}
                onPress={() => handleStartFix(item.id)}
                disabled={isBusy}
              >
                <Text style={styles.actionButtonText}>Start Fix</Text>
              </TouchableOpacity>
            ) : item.status === "in_progress" ? (
              <TouchableOpacity
                style={[styles.actionButton, { backgroundColor: "#10b981" }]}
                onPress={() => handleResolve(item.id)}
                disabled={isBusy}
              >
                <Text style={styles.actionButtonText}>Mark Resolved</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.secondaryBtn,
                  { borderColor: "#ef4444", backgroundColor: "#ef444415" },
                ]}
                onPress={() => handleDeleteResolved(item.id)}
                disabled={isBusy}
              >
                <Text style={[styles.secondaryBtnText, { color: "#ef4444" }]}>
                  Remove
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <ResponsiveShell userType="super_admin">
      <View
        style={[
          styles.container,
          { paddingTop: insets.top, backgroundColor: colors.background },
        ]}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Repairs & Issues
            </Text>
            <Text style={[styles.title, { color: colors.textDark }]}>
              Maintenance ({filteredRequests.length})
            </Text>
          </View>
          <TouchableOpacity
            style={[
              styles.refreshBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => loadReports(true)}
          >
            <Ionicons name="reload" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterContainer}
          contentContainerStyle={styles.filterContent}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[
                  styles.filterTab,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => setActiveFilter(tab.key)}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    { color: active ? "#fff" : colors.textDark },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={filteredRequests}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderRequestCard}
            contentContainerStyle={styles.listContainer}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadReports(true)}
                tintColor={colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons
                  name="construct-outline"
                  size={54}
                  color={colors.border}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No maintenance requests in this category.
                </Text>
              </View>
            }
          />
        )}

        {/* Landlord Note Modal */}
        <Modal
          visible={noteModal.visible}
          transparent
          animationType="fade"
          onRequestClose={() =>
            setNoteModal({ visible: false, reportId: null, note: "" })
          }
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                Maintenance Note
              </Text>
              <Text style={[styles.modalSub, { color: colors.textMuted }]}>
                Leave a status or resolution update for the tenant.
              </Text>
              <TextInput
                style={[
                  styles.noteInput,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.inputBackground,
                    color: colors.textDark,
                  },
                ]}
                placeholder="e.g., Plumber scheduled for tomorrow 10:00..."
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
                value={noteModal.note}
                onChangeText={(text) =>
                  setNoteModal((prev) => ({ ...prev, note: text }))
                }
              />
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[
                    styles.modalBtn,
                    { backgroundColor: colors.inputBackground },
                  ]}
                  onPress={() =>
                    setNoteModal({ visible: false, reportId: null, note: "" })
                  }
                >
                  <Text style={{ color: colors.textDark, fontWeight: "700" }}>
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: colors.primary }]}
                  onPress={handleSaveNote}
                >
                  <Text style={{ color: "#fff", fontWeight: "700" }}>
                    Save Note
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  title: { fontSize: 26, fontWeight: "800" },
  subtitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  filterContainer: { maxHeight: 46, marginBottom: 14 },
  filterContent: { paddingHorizontal: 20, gap: 8, alignItems: "center" },
  filterTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterTabText: { fontSize: 13, fontWeight: "700" },
  listContainer: { paddingHorizontal: 20, paddingBottom: 120 },
  requestCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    gap: 10,
  },
  requestHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  requestInfo: { flex: 1 },
  tenantRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
    flexWrap: "wrap",
  },
  tenantName: { fontSize: 16, fontWeight: "700" },
  priorityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  priorityText: { fontSize: 10, fontWeight: "800" },
  locationText: { fontSize: 13 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: "700" },
  issueDescription: { fontSize: 14, lineHeight: 20 },
  noteBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  noteLabel: { fontSize: 11, fontWeight: "700" },
  noteText: { fontSize: 13, lineHeight: 18 },
  requestFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 4,
  },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  dateText: { fontSize: 12 },
  actionsRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  actionButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  secondaryBtnText: { fontSize: 12, fontWeight: "700" },
  emptyBox: { alignItems: "center", paddingTop: 70 },
  emptyText: { marginTop: 12, fontSize: 14, fontWeight: "600" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  modalContent: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", marginBottom: 4 },
  modalSub: { fontSize: 13, marginBottom: 14 },
  noteInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 96,
    textAlignVertical: "top",
    marginBottom: 16,
    fontSize: 14,
  },
  modalButtons: { flexDirection: "row", gap: 10 },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
});
