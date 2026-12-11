import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, Platform, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, ScrollView, Image, Modal, TextInput } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import TenantRenewal from "../../components/TenantRenewal";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import {
  acceptApplication,
  cancelApplication as cancelApplicationRequest,
  declineApplication,
  getApiError,
  getMyApplications,
  getSignedContractPdf,
} from "../../lib/api";
import { showAlert, showConfirm } from "../../lib/dialogs";
import ResponsiveShell from "../../components/ResponsiveShell";

export default function Applications() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [processingId, setProcessingId] = useState(null);
  const [openingContract, setOpeningContract] = useState(false);
  const [rejectModal, setRejectModal] = useState({ visible: false, appId: null, reason: "" });

  const fetchApplications = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMyApplications();
      const apps = Array.isArray(res?.data) ? res.data : [];
      setApplications(apps);
    } catch (e) {
      console.error("Failed to load applications:", e);
      setError("Failed to load applications");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { fetchApplications(); }, [fetchApplications]));

  const onRefresh = async () => {
    try {
      setRefreshing(true);
      const res = await getMyApplications();
      const apps = Array.isArray(res?.data) ? res.data : [];
      setApplications(apps);
    } catch (e) {
      console.error("Failed to refresh applications:", e);
    } finally {
      setRefreshing(false);
    }
  };

  const openSignedContract = async (contractId) => {
    const pdfTab = window.open("about:blank", "_blank");
    if (pdfTab) pdfTab.opener = null;
    setOpeningContract(true);
    try {
      const { data } = await getSignedContractPdf(contractId);
      const url = URL.createObjectURL(data);
      if (pdfTab && !pdfTab.closed) {
        pdfTab.location.replace(url);
      } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = `contract_${contractId}.pdf`;
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      pdfTab?.close();
      showAlert("Contract unavailable", "Could not open the signed contract. Try again.");
    } finally {
      setOpeningContract(false);
    }
  };

  const cancelApplication = (applicationId) => {
    showConfirm(
      "Cancel Application",
      "Are you sure you want to cancel this application? You can reapply later.",
      async () => {
        try {
          await cancelApplicationRequest(applicationId);
          setApplications((prev) =>
            prev.map((app) =>
              app.id === applicationId ? { ...app, status: "CANCELLED" } : app
            )
          );
          showAlert("Success", "Application cancelled successfully. You can reapply anytime.");
        } catch (e) {
          console.error("Failed to cancel application:", e);
          showAlert("Error", "Failed to cancel application. Please try again.");
        }
      },
      { confirmText: "Yes, Cancel", cancelText: "No", destructive: true }
    );
  };

  const acceptOffer = async (applicationId) => {
    setProcessingId(applicationId);
    try {
      const { data } = await acceptApplication(applicationId);
      if (!data.contract_id) {
        showAlert("Error", "The contract is unavailable. Please try again.");
        return;
      }
      router.push({ pathname: "/(tenant)/ContractSign", params: { contractId: data.contract_id } });
    } catch (failure) {
      showAlert("Error", getApiError(failure, "Failed to accept the offer."));
    } finally {
      setProcessingId(null);
    }
  };

  const rejectOffer = async () => {
    const { appId, reason } = rejectModal;
    setProcessingId(appId);
    try {
      const { data } = await declineApplication(appId, reason.trim());
      setApplications((current) => current.map((app) => app.id === appId ? data : app));
      setRejectModal({ visible: false, appId: null, reason: "" });
      showAlert("Offer declined", "The landlord has been notified.");
    } catch (failure) {
      showAlert("Error", getApiError(failure, "Failed to decline the offer."));
    } finally {
      setProcessingId(null);
    }
  };

  const checkOfferExpired = (deadline) => deadline && new Date() > new Date(deadline + "T23:59:59");

  const formatDateTime = (dateString) => {
    if (!dateString) return "Unknown";
    const date = new Date(dateString);
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    
    const dayName = days[date.getDay()];
    const day = date.getDate();
    const month = months[date.getMonth()];
    const year = date.getFullYear();
    
    const getOrdinalSuffix = (n) => {
      const s = ["th", "st", "nd", "rd"];
      const v = n % 100;
      return n + (s[(v - 20) % 10] || s[v] || s[0]);
    };
    
    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'pm' : 'am';
    hours = hours % 12;
    hours = hours ? hours : 12;
    
    return `${dayName}, ${getOrdinalSuffix(day)} ${month}, ${year} at ${hours}:${minutes}${ampm}`;
  };

  const filteredApplications = applications.filter((app) => {
    if (filterStatus === "all") return true;
    return app.status?.toLowerCase() === filterStatus.toLowerCase();
  });

  const getStatusStyle = (status) => {
    const statusLower = status?.toLowerCase();
    switch (statusLower) {
      case "pending":
        return {
          color: "#f59e0b",
          bgColor: "#f59e0b20",
          icon: "time-outline",
        };
      case "offered":
        return {
          color: "#3b82f6",
          bgColor: "#3b82f620",
          icon: "mail-outline",
        };
      case "accepted":
        return {
          color: "#10b981",
          bgColor: "#10b98120",
          icon: "checkmark-circle-outline",
        };
      case "rejected":
        return {
          color: "#ef4444",
          bgColor: "#ef444420",
          icon: "close-circle-outline",
        };
      case "cancelled":
        return {
          color: "#6b7280",
          bgColor: "#6b728020",
          icon: "close-circle-outline",
        };
      default:
        return {
          color: colors.textMuted,
          bgColor: colors.inputBackground,
          icon: "ellipsis-horizontal-outline",
        };
    }
  };

  const renderApplicationCard = ({ item }) => {
    const statusStyle = getStatusStyle(item.status);
    const formattedDateTime = formatDateTime(item.created_at);
    const canCancel = item.status?.toLowerCase() === "pending";
    const isCancelled = item.status?.toLowerCase() === "cancelled";
    const isOffered = item.status?.toLowerCase() === "offered";
    const offerExpired = isOffered && checkOfferExpired(item.accept_deadline);
    const isProcessing = processingId === item.id;
    const canViewPayment = item.contract_id && ["ACCEPTED", "PAID"].includes(item.status);

    return (
      <View
        style={[styles.applicationCard, { backgroundColor: colors.card, borderColor: colors.border, opacity: isCancelled ? 0.6 : 1 }]}
      >
        <TouchableOpacity
          disabled={isCancelled}
          onPress={() => {
            if (item.block_id) {
              router.push({ pathname: "/(tenant)/Searchview", params: { id: item.block_id } });
            }
          }}
        >
          <View style={styles.cardHeader}>
            <View style={[styles.imagePlaceholder, { backgroundColor: colors.inputBackground }]}>
              {item.hostel_image ? (
                <Image source={{ uri: item.hostel_image }} style={styles.hostelImage} resizeMode="cover" />
              ) : (
                <Ionicons name="images-outline" size={24} color={colors.textMuted} />
              )}
            </View>
            <View style={styles.hostelInfo}>
              <Text style={[styles.hostelName, { color: colors.textDark }]}>{item.hostel_name || "Unknown Hostel"}</Text>
              <Text style={[styles.hostelLocation, { color: colors.textMuted }]}>
                <Ionicons name="location-outline" size={12} color={colors.textMuted} /> {item.hostel_location || "Location not specified"}
              </Text>
              <Text style={[styles.applicationDate, { color: colors.textMuted }]}>Applied {formattedDateTime}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: statusStyle.bgColor }]}>
              <Ionicons name={statusStyle.icon} size={14} color={statusStyle.color} />
              <Text style={[styles.statusText, { color: statusStyle.color }]}>
                {item.status_display || item.status || "Unknown"}
              </Text>
            </View>
          </View>

          {item.status?.toLowerCase() === "offered" && item.accept_deadline && (
            <View style={[styles.infoBox, { backgroundColor: offerExpired ? "#ef444410" : "#3b82f610", borderColor: offerExpired ? "#ef444440" : "#3b82f640" }]}>
              <Ionicons name={offerExpired ? "alert-circle-outline" : "alarm-outline"} size={16} color={offerExpired ? "#ef4444" : "#3b82f6"} />
              <Text style={[styles.infoText, { color: offerExpired ? "#ef4444" : "#3b82f6" }]}>
                {offerExpired ? "Offer expired!" : `Accept by: ${new Date(item.accept_deadline + "T00:00:00").toLocaleDateString()}`}
              </Text>
            </View>
          )}

          {item.status === "PAID" && item.assigned_room && item.assigned_bed && (
            <Text style={{ color: colors.textDark }}>Room {item.assigned_room} / Bed {item.assigned_bed}</Text>
          )}
          {item.status?.toLowerCase() === "accepted" && item.has_contract && (
            <View style={[styles.infoBox, { backgroundColor: "#10b98110", borderColor: "#10b98140" }]}>
              <Ionicons name="document-text-outline" size={16} color="#10b981" />
              <Text style={[styles.infoText, { color: "#10b981" }]}>Contract available</Text>
            </View>
          )}

          {item.processed_at && (
            <View style={styles.detailRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
              <Text style={[styles.detailText, { color: colors.textMuted }]}>
                Processed: {new Date(item.processed_at).toLocaleDateString()}
              </Text>
            </View>
          )}

          {isCancelled && (
            <View style={[styles.infoBox, { backgroundColor: "#ef444410", borderColor: "#ef444440" }]}>
              <Ionicons name="close-circle-outline" size={16} color="#ef4444" />
              <Text style={[styles.infoText, { color: "#ef4444" }]}>This application has been cancelled</Text>
            </View>
          )}

          {item.group_id && (
            <Text style={[styles.detailText, { color: colors.textMuted }]}>Group application</Text>
          )}
          <View style={styles.cardFooter}>
            {Platform.OS === "web" && item.has_signed_contract && (
              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.viewButton, { backgroundColor: colors.primary }]}
                onPress={() => openSignedContract(item.contract_id)}
                disabled={openingContract}
              >
                <Ionicons name="document-text-outline" size={16} color="#fff" />
                <Text style={styles.viewButtonText}>View signed PDF</Text>
              </TouchableOpacity>
            )}
            {!isCancelled ? (
              <>
                {isOffered && !offerExpired ? (
                  <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
                    <TouchableOpacity
                      style={[styles.acceptButton, { backgroundColor: "#10b981", flex: 1 }]}
                      onPress={() => acceptOffer(item.id)}
                      disabled={isProcessing}
                    >
                      {isProcessing ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <>
                          <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
                          <Text style={styles.acceptButtonText}>Accept</Text>
                        </>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.rejectButton, { flex: 1 }]}
                      onPress={() => setRejectModal({ visible: true, appId: item.id, reason: "" })}
                      disabled={isProcessing}
                    >
                      {isProcessing ? (
                        <ActivityIndicator color="#ef4444" size="small" />
                      ) : (
                        <>
                          <Ionicons name="close-circle-outline" size={16} color="#ef4444" />
                          <Text style={styles.rejectButtonText}>Decline</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <TouchableOpacity
                      style={[styles.viewButton, { backgroundColor: colors.primary }]}
                      onPress={() => {
                        if (item.block_id) {
                          router.push({ pathname: "/(tenant)/Searchview", params: { id: item.block_id } });
                        }
                      }}
                    >
                      <Text style={styles.viewButtonText}>View Hostel</Text>
                      <Ionicons name="arrow-forward" size={14} color="#fff" />
                    </TouchableOpacity>
                    {canViewPayment && (
                      <TouchableOpacity
                        style={[styles.viewButton, { backgroundColor: colors.primary }]}
                        onPress={() => router.push({ pathname: "/(tenant)/Payment", params: { contractId: item.contract_id } })}
                      >
                        <Text style={styles.viewButtonText}>{item.status === "PAID" ? "View payment" : "Pay"}</Text>
                      </TouchableOpacity>
                    )}
                    {canCancel && (
                      <TouchableOpacity
                        style={[styles.cancelButton, { borderColor: colors.border }]}
                        onPress={() => cancelApplication(item.id)}
                      >
                        <Ionicons name="close-circle-outline" size={16} color="#ef4444" />
                        <Text style={styles.cancelButtonText}>Cancel</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </>
            ) : (
              <TouchableOpacity
                style={[styles.reapplyButton, { backgroundColor: colors.primary }]}
                onPress={() => {
                  if (item.block_id) {
                    router.push({ pathname: "/(tenant)/Searchview", params: { id: item.block_id } });
                  }
                }}
              >
                <Text style={styles.viewButtonText}>Reapply</Text>
                <Ionicons name="refresh" size={14} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
          {item.renewals?.map((record) => (
            <TenantRenewal key={record.id} record={record} contractId={item.contract_id}
              active={item.status === "PAID"} reload={onRefresh} />
          ))}
      </View>
    );
  };

  return (
    <ResponsiveShell userType="tenant">
      <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textDark }]}>My Applications</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {filteredApplications.length} {filteredApplications.length === 1 ? "application" : "applications"}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.viewButton, { backgroundColor: colors.primary }]}
          onPress={() => router.push("/(tenant)/Groupsearch")}
        >
          <Text style={styles.viewButtonText}>Group applications</Text>
        </TouchableOpacity>
      </View>

      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
        style={styles.filterScrollView}
      >
        {["all", "pending", "offered", "accepted", "rejected", "cancelled"].map((status) => (
          <TouchableOpacity
            key={status}
            style={[
              styles.filterTab,
              { borderColor: colors.border },
              filterStatus === status && { backgroundColor: colors.primary + "22", borderColor: colors.primary },
            ]}
            onPress={() => setFilterStatus(status)}
          >
            <Text
              style={[
                styles.filterTabText,
                { color: filterStatus === status ? colors.primary : colors.textMuted },
              ]}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 20 }}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={{ marginTop: 12, color: colors.textDark }}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.primary }]}
            onPress={fetchApplications}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : filteredApplications.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="document-outline" size={64} color={colors.textMuted} />
          <Text style={[styles.emptyTitle, { color: colors.textDark }]}>No Applications</Text>
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {filterStatus === "all"
              ? "You haven't applied to any hostels yet. Start exploring and apply!"
              : `You don't have any ${filterStatus} applications.`}
          </Text>
          <TouchableOpacity
            style={[styles.exploreButton, { backgroundColor: colors.primary }]}
            onPress={() => router.push("/Search")}
          >
            <Text style={styles.exploreButtonText}>Explore Hostels</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredApplications}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderApplicationCard}
          contentContainerStyle={[styles.listContainer, { paddingBottom: 100 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
          }
        />
      )}

      <Modal
        visible={rejectModal.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModal({ visible: false, appId: null, reason: "" })}
      >
        <View style={[styles.modalOverlay, { backgroundColor: "rgba(0,0,0,0.5)" }]}>
          <View style={[styles.modalContent, { backgroundColor: colors.card }]}>
            <Text style={[styles.modalTitle, { color: colors.textDark }]}>Decline offer</Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              Tell the landlord why you’re declining this offer (optional)
            </Text>
            
            <TextInput
              style={[styles.reasonInput, { 
                backgroundColor: colors.inputBackground,
                color: colors.textDark,
                borderColor: colors.border
              }]}
              placeholder="Your reason..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={4}
              maxLength={1000}
              value={rejectModal.reason}
              onChangeText={(text) =>
                setRejectModal({ ...rejectModal, reason: text })
              }
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: colors.inputBackground }]}
                onPress={() => setRejectModal({ visible: false, appId: null, reason: "" })}
              >
                <Text style={[styles.modalButtonText, { color: colors.textDark }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, { backgroundColor: "#ef4444" }]}
                onPress={rejectOffer}
                disabled={processingId !== null}
              >
                {processingId === rejectModal.appId ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={[styles.modalButtonText, { color: "#fff" }]}>
                    Decline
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    marginTop: 2,
  },
  filterScrollView: {
    flexGrow: 0,
    marginBottom: 8,
  },
  filterContainer: {
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  filterTab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: "500",
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  applicationCard: {
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 16,
    padding: 16,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
    gap: 12,
  },
  imagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    overflow: 'hidden',
  },
  hostelImage: {
    width: '100%',
    height: '100%',
  },
  hostelInfo: {
    flex: 1,
  },
  hostelName: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 4,
  },
  hostelLocation: {
    fontSize: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  applicationDate: {
    fontSize: 11,
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 4,
    marginLeft: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600",
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
    gap: 8,
  },
  infoText: {
    fontSize: 13,
    fontWeight: "500",
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    gap: 6,
  },
  detailText: {
    fontSize: 13,
  },
  cardFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 8,
  },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
  },
  viewButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  cancelButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
  },
  cancelButtonText: {
    color: "#ef4444",
    fontSize: 14,
    fontWeight: "600",
  },
  acceptButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
  },
  acceptButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  rejectButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ef4444",
    gap: 4,
  },
  rejectButtonText: {
    color: "#ef4444",
    fontSize: 14,
    fontWeight: "600",
  },
  reapplyButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    paddingBottom: 100,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "600",
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  exploreButton: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  exploreButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  retryButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  retryButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    marginBottom: 16,
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    fontSize: 14,
    minHeight: 100,
    textAlignVertical: "top",
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  modalButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
