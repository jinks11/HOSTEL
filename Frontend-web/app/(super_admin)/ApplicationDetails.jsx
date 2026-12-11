/**
 * @fileoverview Landlord Application & Tenant Profile Review screen (`/(super_admin)/ApplicationDetails`).
 * Displays a read-only tenant profile (from `/apply/application/<id>/applicant-profile/`),
 * request/tenancy metadata, applicant contact actions, and decision workflows
 * (offer with deadline, reject with reason, withdraw offer, or reconsider rejected/expired requests).
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Modal,
  TextInput,
  Linking,
  Platform,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import DatePickerField from "../../components/DatePickerField";
import {
  getLandlordApplications,
  getApplicantProfile,
  reviewApplication,
} from "../../lib/api";
import { showAlert } from "../../lib/dialogs";

function getStatusMeta(status) {
  switch ((status || "").toUpperCase()) {
    case "PAID":
      return { color: "#10b981", bg: "#10b98120", label: "PAID (ACTIVE TENANT)" };
    case "ACCEPTED":
      return { color: "#0d9488", bg: "#0d948820", label: "ACCEPTED (AWAITING PAYMENT)" };
    case "OFFERED":
      return { color: "#3b82f6", bg: "#3b82f620", label: "OFFERED" };
    case "REJECTED":
      return { color: "#ef4444", bg: "#ef444420", label: "DENIED" };
    case "EXPIRED":
      return { color: "#6b7280", bg: "#6b728020", label: "EXPIRED" };
    case "CANCELLED":
      return { color: "#6b7280", bg: "#6b728020", label: "CANCELLED" };
    default:
      return { color: "#f59e0b", bg: "#f59e0b20", label: "PENDING REVIEW" };
  }
}

export default function ApplicationDetails() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [application, setApplication] = useState(null);
  const [applicantProfile, setApplicantProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const defaultDeadline = () =>
    new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

  const [showDeadlineModal, setShowDeadlineModal] = useState(false);
  const [deadlineDate, setDeadlineDate] = useState(defaultDeadline());
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const loadApplicationDetails = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      const [appsRes, profileRes] = await Promise.all([
        getLandlordApplications(),
        getApplicantProfile(id).catch(() => null),
      ]);

      const list = appsRes?.data?.results || appsRes?.data || [];
      const app = (Array.isArray(list) ? list : []).find(
        (a) => a.id.toString() === id.toString()
      );

      if (!app) {
        showAlert("Error", "Application not found.", () => router.back());
        return;
      }

      const profile = profileRes?.data || app.applicant || {};
      setApplicantProfile(profile);
      setApplication({
        ...app,
        tenant_name: profile.name || profile.email || "Unknown Tenant",
        tenant_email: profile.email || "N/A",
        tenant_phone: profile.phone || "N/A",
        tenant_gender: profile.gender || "N/A",
        tenant_dob: profile.dob || "N/A",
        tenant_age: profile.age ?? null,
        tenant_address: profile.address || "N/A",
        tenant_university: profile.university || "N/A",
        tenant_program: profile.study_program || "N/A",
        tenant_avatar: profile.profile_picture || null,
        hostel_name: app.hostel_name || app.block || "Unknown Hostel",
        applied_date: app.created_at
          ? new Date(app.created_at).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
            })
          : "N/A",
        processed_date: app.processed_at
          ? new Date(app.processed_at).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : null,
      });
    } catch (err) {
      console.error("Failed to load application:", err);
      showAlert("Error", "Failed to load application details.", () =>
        router.back()
      );
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    loadApplicationDetails();
  }, [loadApplicationDetails]);

  const submitReview = async (action, extra = {}) => {
    try {
      setSubmitting(true);
      await reviewApplication(application.id, { action, ...extra });
      const label = action === "offer" ? "offered" : "denied";
      showAlert("Success", `Request has been ${label} successfully.`, () => {
        loadApplicationDetails();
      });
    } catch (err) {
      console.error(`Failed to ${action} application:`, err);
      showAlert(
        "Error",
        err.response?.data?.detail ||
          `Failed to update request. Please try again.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOfferConfirm = async () => {
    if (!deadlineDate) {
      showAlert("Missing Date", "Please select an acceptance deadline.");
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + 14);

    const [yyyy, mm, dd] = deadlineDate.split("-").map(Number);
    const selectedDate = new Date(yyyy, (mm || 1) - 1, dd || 1);
    selectedDate.setHours(0, 0, 0, 0);

    if (Number.isNaN(selectedDate.getTime()) || selectedDate < tomorrow) {
      showAlert(
        "Invalid Date",
        "The acceptance deadline must be at least tomorrow."
      );
      return;
    }
    if (selectedDate > maxDate) {
      showAlert(
        "Invalid Date",
        "Please select a deadline within 14 days from today."
      );
      return;
    }

    setShowDeadlineModal(false);
    await submitReview("offer", { accept_deadline: deadlineDate });
  };

  const handleRejectConfirm = async () => {
    setShowRejectModal(false);
    await submitReview("reject", {
      reason: rejectReason.trim() || undefined,
    });
    setRejectReason("");
  };

  const openContact = async (url, label) => {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.open(url, "_self");
        return;
      }
      const supported = await Linking.canOpenURL(url);
      if (supported) await Linking.openURL(url);
      else showAlert("Unavailable", `Cannot open ${label} on this device.`);
    } catch {
      showAlert("Error", `Unable to open ${label}.`);
    }
  };

  if (loading) {
    return (
      <ResponsiveShell userType="super_admin">
        <View style={[styles.container, { backgroundColor: colors.background }]}>
          <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
            <TouchableOpacity onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={28} color={colors.textDark} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.textDark }]}>
              Request & Tenant Profile
            </Text>
            <View style={{ width: 28 }} />
          </View>
          <View style={styles.centerContent}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        </View>
      </ResponsiveShell>
    );
  }

  if (!application) return null;

  const upperStatus = (application.status || "PENDING").toUpperCase();
  const statusMeta = getStatusMeta(upperStatus);
  const canOffer = ["PENDING", "EXPIRED", "REJECTED"].includes(upperStatus);
  const canReject = ["PENDING", "OFFERED"].includes(upperStatus);
  const isLockedTenancy = ["ACCEPTED", "PAID"].includes(upperStatus);

  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const maxDeadlineDate = new Date();
  maxDeadlineDate.setDate(maxDeadlineDate.getDate() + 14);

  return (
    <ResponsiveShell userType="super_admin">
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={28} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Request & Tenant Profile
          </Text>
          <View style={{ width: 28 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Status & Audit Summary */}
          <View style={styles.section}>
            <View style={styles.statusHeaderRow}>
              <View
                style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}
              >
                <Text style={[styles.statusText, { color: statusMeta.color }]}>
                  {statusMeta.label}
                </Text>
              </View>
              {application.processed_date ? (
                <Text style={[styles.auditText, { color: colors.textMuted }]}>
                  Updated {application.processed_date}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Applicant / Tenant Profile (Read-Only) */}
          <View style={styles.section}>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
                Tenant Profile
              </Text>
              <View
                style={[
                  styles.readOnlyPill,
                  { backgroundColor: colors.inputBackground },
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={12}
                  color={colors.textMuted}
                />
                <Text style={[styles.readOnlyText, { color: colors.textMuted }]}>
                  Read-only identity
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {/* Avatar + Contact Actions */}
              <View style={styles.profileTopRow}>
                {application.tenant_avatar ? (
                  <Image
                    source={{ uri: application.tenant_avatar }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <View
                    style={[
                      styles.avatarFallback,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text style={styles.avatarInitial}>
                      {application.tenant_name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.profileTopInfo}>
                  <Text style={[styles.profileName, { color: colors.textDark }]}>
                    {application.tenant_name}
                  </Text>
                  <Text
                    style={[styles.profileSub, { color: colors.textMuted }]}
                  >
                    {application.tenant_university}
                  </Text>
                  <View style={styles.contactButtonsRow}>
                    {application.tenant_phone !== "N/A" ? (
                      <TouchableOpacity
                        style={[
                          styles.contactBtn,
                          {
                            backgroundColor: colors.primary + "15",
                            borderColor: colors.primary + "40",
                          },
                        ]}
                        onPress={() =>
                          openContact(
                            `tel:${application.tenant_phone}`,
                            "phone dialer"
                          )
                        }
                      >
                        <Ionicons
                          name="call"
                          size={14}
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.contactBtnText,
                            { color: colors.primary },
                          ]}
                        >
                          Call
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    {application.tenant_email !== "N/A" ? (
                      <TouchableOpacity
                        style={[
                          styles.contactBtn,
                          {
                            backgroundColor: colors.primary + "15",
                            borderColor: colors.primary + "40",
                          },
                        ]}
                        onPress={() =>
                          openContact(
                            `mailto:${application.tenant_email}`,
                            "email client"
                          )
                        }
                      >
                        <Ionicons
                          name="mail"
                          size={14}
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.contactBtnText,
                            { color: colors.primary },
                          ]}
                        >
                          Email
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <ProfileRow
                icon="mail"
                label="Email Address"
                value={application.tenant_email}
                colors={colors}
              />
              <ProfileRow
                icon="call"
                label="Phone Number"
                value={application.tenant_phone}
                colors={colors}
              />
              <ProfileRow
                icon="male-female"
                label="Gender"
                value={
                  application.tenant_gender === "M"
                    ? "Male"
                    : application.tenant_gender === "F"
                    ? "Female"
                    : application.tenant_gender
                }
                colors={colors}
              />
              <ProfileRow
                icon="calendar-outline"
                label="Date of Birth"
                value={
                  application.tenant_dob !== "N/A"
                    ? `${new Date(application.tenant_dob).toLocaleDateString(
                        "en-US",
                        { month: "long", day: "numeric", year: "numeric" }
                      )}${
                        application.tenant_age !== null
                          ? ` (${application.tenant_age} yrs)`
                          : ""
                      }`
                    : "N/A"
                }
                colors={colors}
              />
              <ProfileRow
                icon="location-outline"
                label="Home Address"
                value={application.tenant_address}
                colors={colors}
              />
              <ProfileRow
                icon="school"
                label="University"
                value={application.tenant_university}
                colors={colors}
              />
              <ProfileRow
                icon="book"
                label="Study Program"
                value={application.tenant_program}
                colors={colors}
                isLast
              />
            </View>
          </View>

          {/* Application & Tenancy Details */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
              Request & Tenancy Details
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <ProfileRow
                icon="business"
                label="Property / Hostel Block"
                value={application.hostel_name}
                colors={colors}
              />
              {application.group_id && (
                <ProfileRow
                  icon="people-outline"
                  label="Group application reference"
                  value={application.group_id}
                  colors={colors}
                />
              )}
              <ProfileRow
                icon="cash-outline"
                label="Monthly Bedspace Rent"
                value={
                  application.bedspace_price
                    ? `K ${application.bedspace_price}`
                    : "N/A"
                }
                colors={colors}
              />
              <ProfileRow
                icon="calendar"
                label="Request Submitted"
                value={application.applied_date}
                colors={colors}
              />
              {application.accept_deadline ? (
                <ProfileRow
                  icon="hourglass-outline"
                  label="Offer Acceptance Deadline"
                  value={application.accept_deadline}
                  colors={colors}
                />
              ) : null}
              {application.contract_start_date || application.contract_end_date ? (
                <ProfileRow
                  icon="document-text-outline"
                  label="Lease Period"
                  value={`${application.contract_start_date || "TBD"} → ${
                    application.contract_end_date || "TBD"
                  }`}
                  colors={colors}
                  isLast
                />
              ) : (
                <ProfileRow
                  icon="document-text-outline"
                  label="Contract Status"
                  value={
                    application.has_contract
                      ? "Contract Generated"
                      : "Pending Offer"
                  }
                  colors={colors}
                  isLast
                />
              )}
            </View>
          </View>

          {application.recommendations?.length > 0 && (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Caretaker recommendations</Text>
              {application.recommendations.map((item) => (
                <ProfileRow key={item.id} icon="chatbubble-outline" colors={colors}
                  label={item.caretaker_name}
                  value={[
                    item.recommendation === "approve" ? "Recommend approval" : "Recommend rejection",
                    item.reason,
                  ].filter(Boolean).join("\n")} />
              ))}
            </View>
          )}

          {/* Decision Actions */}
          <View style={styles.section}>
            {isLockedTenancy ? (
              <View
                style={[
                  styles.lockedBanner,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color="#10b981"
                />
                <Text
                  style={[styles.lockedBannerText, { color: colors.textMuted }]}
                >
                  This contract is signed/paid, so the approval decision is
                  locked to preserve tenancy history.
                </Text>
              </View>
            ) : (
              <View style={styles.actionsStack}>
                {canOffer ? (
                  <TouchableOpacity
                    style={[styles.approveButton, { backgroundColor: "#10b981" }]}
                    onPress={() => setShowDeadlineModal(true)}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <>
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color="#fff"
                        />
                        <Text style={styles.buttonText}>
                          {upperStatus === "PENDING"
                            ? "Accept Request & Send Offer"
                            : "Re-open & Send Offer"}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : null}

                {canReject ? (
                  <TouchableOpacity
                    style={[
                      styles.rejectButton,
                      { backgroundColor: colors.card, borderColor: "#ef4444" },
                    ]}
                    onPress={() => setShowRejectModal(true)}
                    disabled={submitting}
                  >
                    <Ionicons name="close-circle" size={22} color="#ef4444" />
                    <Text
                      style={[styles.rejectButtonText, { color: "#ef4444" }]}
                    >
                      {upperStatus === "OFFERED"
                        ? "Withdraw Offer & Deny"
                        : "Deny Request"}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          </View>
        </ScrollView>

        {/* Offer Deadline Modal */}
        <Modal
          visible={showDeadlineModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDeadlineModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                Set Acceptance Deadline
              </Text>
              <Text
                style={[styles.modalSubtitle, { color: colors.textMuted }]}
              >
                Choose the last date the tenant can accept this bedspace offer.
              </Text>

              <DatePickerField
                value={deadlineDate}
                onChange={(formatted) => setDeadlineDate(formatted)}
                outputFormat="YYYY-MM-DD"
                placeholder="YYYY-MM-DD"
                minimumDate={tomorrowDate}
                maximumDate={maxDeadlineDate}
                accessibilityLabel="Acceptance Deadline"
              />

              <Text style={[styles.dateHint, { color: colors.textMuted }]}>
                Must be between tomorrow and 14 days from today.
              </Text>

              <View style={styles.modalButtonContainer}>
                <TouchableOpacity
                  style={[
                    styles.modalButton,
                    { backgroundColor: colors.inputBackground },
                  ]}
                  onPress={() => setShowDeadlineModal(false)}
                >
                  <Text
                    style={[styles.modalButtonText, { color: colors.textDark }]}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalButton, { backgroundColor: "#10b981" }]}
                  onPress={handleOfferConfirm}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={[styles.modalButtonText, { color: "#fff" }]}>
                      Send Offer
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* Reject Reason Modal */}
        <Modal
          visible={showRejectModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowRejectModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: colors.textDark }]}>
                {upperStatus === "OFFERED" ? "Withdraw Offer" : "Deny Request"}
              </Text>
              <Text
                style={[styles.modalSubtitle, { color: colors.textMuted }]}
              >
                Optionally share a reason with the applicant. They will be
                notified automatically.
              </Text>

              <TextInput
                style={[
                  styles.reasonInput,
                  {
                    borderColor: colors.border,
                    color: colors.textDark,
                    backgroundColor: colors.inputBackground,
                  },
                ]}
                placeholder="Reason (optional)..."
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={3}
                value={rejectReason}
                onChangeText={setRejectReason}
              />

              <View style={styles.modalButtonContainer}>
                <TouchableOpacity
                  style={[
                    styles.modalButton,
                    { backgroundColor: colors.inputBackground },
                  ]}
                  onPress={() => setShowRejectModal(false)}
                >
                  <Text
                    style={[styles.modalButtonText, { color: colors.textDark }]}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalButton, { backgroundColor: "#ef4444" }]}
                  onPress={handleRejectConfirm}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={[styles.modalButtonText, { color: "#fff" }]}>
                      Confirm Deny
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </ResponsiveShell>
  );
}

function ProfileRow({ icon, label, value, colors, isLast = false }) {
  return (
    <View>
      <View style={styles.infoRow}>
        <Ionicons name={icon} size={18} color={colors.primary} />
        <View style={styles.infoContent}>
          <Text style={[styles.infoLabel, { color: colors.textMuted }]}>
            {label}
          </Text>
          <Text style={[styles.infoValue, { color: colors.textDark }]}>
            {value}
          </Text>
        </View>
      </View>
      {!isLast && (
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  headerTitle: { fontSize: 20, fontWeight: "800" },
  centerContent: { flex: 1, justifyContent: "center", alignItems: "center" },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 140 },
  section: { marginBottom: 22 },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 18, fontWeight: "800", marginBottom: 8 },
  readOnlyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  readOnlyText: { fontSize: 11, fontWeight: "600" },
  statusHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
  },
  statusText: { fontSize: 12, fontWeight: "800", letterSpacing: 0.5 },
  auditText: { fontSize: 12, fontWeight: "500" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  profileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarImage: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: { color: "#fff", fontSize: 24, fontWeight: "800" },
  profileTopInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 18, fontWeight: "800" },
  profileSub: { fontSize: 13, fontWeight: "500" },
  contactButtonsRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  contactBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  contactBtnText: { fontSize: 12, fontWeight: "700" },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  infoContent: { flex: 1 },
  infoLabel: { fontSize: 12, fontWeight: "600", marginBottom: 3 },
  infoValue: { fontSize: 15, fontWeight: "700" },
  divider: { height: 1, marginVertical: 14 },
  actionsStack: { gap: 12 },
  approveButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
  },
  rejectButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 15,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  rejectButtonText: { fontSize: 15, fontWeight: "800" },
  lockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  lockedBannerText: { flex: 1, fontSize: 13, lineHeight: 19 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  modalContent: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 22,
    width: "100%",
    maxWidth: 420,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", marginBottom: 6 },
  modalSubtitle: { fontSize: 13, marginBottom: 16, lineHeight: 19 },
  dateHint: { fontSize: 12, marginTop: 8, marginBottom: 18 },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    minHeight: 88,
    textAlignVertical: "top",
    marginBottom: 18,
  },
  modalButtonContainer: { flexDirection: "row", gap: 12 },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
  },
  modalButtonText: { fontSize: 14, fontWeight: "700" },
});
