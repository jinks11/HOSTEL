/*
Overview:
- Tenant screen for viewing application list/statuses.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Shows applications and related actions; routed via Expo Router.
*/

import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, RefreshControl, ScrollView, Image, Alert, Modal, TextInput } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import TenantRenewal from "../../components/TenantRenewal";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useTheme } from "../../contexts/ThemeContext";
import { getMyApplications, getAuthToken, API_BASE } from "../../services/api";
import BottomNav from "../../components/BottomNav";

const statusDescriptions = {
  all: "View all your applications",
  pending: "Waiting for landlord review",
  offered: "Landlord offered you a bedspace - accept or reject",
  accepted: "You accepted the offer and signed the contract, but just awaiting the rental payment",
  paid: "Payment completed - application finalized",
  rejected: "Application was rejected by landlord",
  expired: "Offer deadline has passed",
  cancelled: "You cancelled this application",
};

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
  const [rejectModal, setRejectModal] = useState({ visible: false, appId: null, reason: "" });

  useEffect(() => {
    fetchApplications();
  }, []);

  // Refresh applications when screen gains focus (e.g., returning from contract signing)
  useFocusEffect(
    React.useCallback(() => {
      fetchApplications();
    }, [])
  );

  const fetchApplications = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMyApplications();
      const apps = Array.isArray(res?.data) ? res.data : [];
      console.log("Fetched applications:", JSON.stringify(apps, null, 2));
      apps.forEach((app) => {
        console.log(`App ${app.id}:`, {
          status: app.status,
          has_contract: app.has_contract,
          contract_id: app.contract_id,
        });
      });
      setApplications(apps);
    } catch (e) {
      console.error("Failed to load applications:", e);
      setError("Failed to load applications");
    } finally {
      setLoading(false);
    }
  };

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

  const cancelApplication = async (applicationId) => {
    return new Promise((resolve) => {
      Alert.alert(
        "Cancel Application",
        "Are you sure you want to cancel this application? You can reapply later.",
        [
          {
            text: "No",
            onPress: () => resolve(),
            style: "cancel",
          },
          {
            text: "Yes, Cancel",
            onPress: async () => {
              try {
                const baseUrl = API_BASE || "http://localhost:8000";
                await fetch(
                  `${baseUrl}/apply/application/${applicationId}/cancel/`,
                  {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      Authorization: `Bearer ${await getAuthToken()}`,
                    },
                  }
                );

                setApplications(
                  applications.map((app) =>
                    app.id === applicationId ? { ...app, status: "CANCELLED" } : app
                  )
                );

                Alert.alert("Success", "Application cancelled successfully. You can reapply anytime.");
                resolve();
              } catch (e) {
                console.error("Failed to cancel application:", e);
                Alert.alert("Error", "Failed to cancel application. Please try again.");
                resolve();
              }
            },
            style: "destructive",
          },
        ]
      );
    });
  };

  const downloadContract = async (contractId, hostelName) => {
    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();
      
      // Fetch contract details
      const response = await fetch(`${baseUrl}/apply/contracts/${contractId}/`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        Alert.alert("Error", "Failed to fetch contract details");
        return;
      }

      const contractData = await response.json();
      
      if (!contractData.signed_document) {
        Alert.alert("Error", "Contract PDF not available yet");
        return;
      }

      const pdfUrl = contractData.signed_document.startsWith('http') 
        ? contractData.signed_document 
        : baseUrl + contractData.signed_document;

      // Fetch the PDF file
      const pdfResponse = await fetch(pdfUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!pdfResponse.ok) {
        Alert.alert("Error", "Failed to download contract PDF");
        return;
      }

      const blob = await pdfResponse.blob();
      const filename = `${hostelName}_contract_${contractId}.pdf`;
      const fileUri = FileSystem.documentDirectory + filename;
      
      // Convert blob to base64
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64data = reader.result.split(',')[1];
          await FileSystem.writeAsStringAsync(fileUri, base64data, {
            encoding: FileSystem.EncodingType.Base64,
          });
          
          // Share/download the file
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(fileUri, {
              mimeType: 'application/pdf',
              dialogTitle: 'Download Contract',
            });
          } else {
            Alert.alert("Success", `Contract saved to: ${filename}`);
          }
        } catch (e) {
          Alert.alert("Error", "Failed to save contract: " + e.message);
        }
      };
      reader.readAsDataURL(blob);
    } catch (e) {
      console.error("Failed to download contract:", e);
      Alert.alert("Error", "Failed to download contract: " + e.message);
    }
  };

  const acceptOffer = async (applicationId) => {
    setProcessingId(applicationId);
    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();
      
      const response = await fetch(
        `${baseUrl}/apply/application/${applicationId}/accept/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }
      );

      // Check content type before parsing
      const contentType = response.headers.get("content-type");
      
      if (!response.ok) {
        let errorMessage = "Failed to accept offer";
        
        if (contentType && contentType.includes("application/json")) {
          try {
            const errorData = await response.json();
            errorMessage = errorData.detail || errorMessage;
          } catch (e) {
            console.error("Failed to parse error response:", e);
          }
        } else {
          const text = await response.text();
          console.error("Server error response:", text.substring(0, 200));
          errorMessage = `Server error (${response.status}). Please try again.`;
        }
        
        Alert.alert("Error", errorMessage);
        setProcessingId(null);
        return;
      }

      const data = await response.json();
      
      // Don't update status to ACCEPTED yet - it stays OFFERED until contract is signed
      // Status will change to ACCEPTED after contract signing

      Alert.alert("Success", "Offer accepted! You'll now need to sign a contract.");
      
      // Navigate to contract signing flow with contract ID
      if (data.contract_id) {
        router.push({
          pathname: "/(tenant)/ContractSign",
          params: { 
            applicationId: applicationId.toString(),
            contractId: data.contract_id.toString()
          }
        });
      } else {
        Alert.alert("Error", "Contract was not created. Please try again or contact support.");
      }
      
    } catch (e) {
      console.error("Failed to accept offer:", e);
      Alert.alert("Error", "Failed to accept offer. Please try again.");
    } finally {
      setProcessingId(null);
    }
  };

  const rejectOffer = async () => {
    const appId = rejectModal.appId;
    setRejectModal({ visible: false, appId: null, reason: "" });
    setProcessingId(appId);
    
    try {
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();
      
      const response = await fetch(
        `${baseUrl}/apply/application/${appId}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: "REJECTED" }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        Alert.alert("Error", errorData.detail || "Failed to reject offer");
        setProcessingId(null);
        return;
      }

      // Update local state
      setApplications(
        applications.map((app) =>
          app.id === appId ? { ...app, status: "REJECTED" } : app
        )
      );

      Alert.alert("Success", "Offer rejected. You can apply to other hostels.");
      
    } catch (e) {
      console.error("Failed to reject offer:", e);
      Alert.alert("Error", "Failed to reject offer. Please try again.");
    } finally {
      setProcessingId(null);
    }
  };

  const checkOfferExpired = (deadline) => {
    if (!deadline) return false;
    return new Date() > new Date(deadline);
  };

  const getStatusDisplayName = (status) => {
    const displayNames = {
      all: "All",
      pending: "Pending",
      offered: "Offered",
      accepted: "Awaiting Payment",
      paid: "Paid",
      rejected: "Rejected",
      expired: "Expired",
      cancelled: "Cancelled",
    };
    return displayNames[status] || status.charAt(0).toUpperCase() + status.slice(1);
  };

  const formatDateShort = (dateString) => {
    if (!dateString) return "";
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return "";
    const dd = String(d.getDate()).padStart(2, "0");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mmm = months[d.getMonth()];
    const yyyy = d.getFullYear();
    return `${dd}-${mmm}-${yyyy}`;
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return "Unknown";
    return formatDateShort(dateString);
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
          color: "#f59e0b",
          bgColor: "#f59e0b20",
          icon: "wallet-outline",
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
    const isAccepted = item.status?.toLowerCase() === "accepted";
    const isPaid = item.status?.toLowerCase() === "paid";
    const offerExpired = isOffered && checkOfferExpired(item.accept_deadline);
    const isProcessing = processingId === item.id;

    return (
      <View
        style={[styles.applicationCard, { backgroundColor: colors.card, borderColor: colors.border, opacity: isCancelled ? 0.6 : 1 }]}
      >
        <TouchableOpacity
          disabled={isCancelled}
          onPress={() => {
            if (isPaid) {
              router.push({
                pathname: "/(tenant)/Payment",
                params: {
                  applicationId: item.id.toString(),
                  contractId: item.contract_id?.toString(),
                },
              });
              return;
            }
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
                {offerExpired ? "Offer expired!" : `Accept by: ${formatDateShort(item.accept_deadline)}`}
              </Text>
            </View>
          )}

          {item.status?.toLowerCase() === "accepted" && (
            <View style={[styles.infoBox, { backgroundColor: "#f59e0b10", borderColor: "#f59e0b40" }]}>
              <Ionicons name="wallet-outline" size={16} color="#f59e0b" />
              <Text style={[styles.infoText, { color: "#f59e0b" }]}>Payment Required - Complete payment to secure your room</Text>
            </View>
          )}

          {item.processed_at && (
            <View style={styles.detailRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
              <Text style={[styles.detailText, { color: colors.textMuted }]}>
                Processed: {formatDateShort(item.processed_at)}
              </Text>
            </View>
          )}

          {isPaid && item.contract_end_date && (
            <View style={styles.detailRow}>
              <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
              <Text style={[styles.detailText, { color: colors.textMuted }]}>
                Valid till: {formatDateShort(item.contract_end_date)}
              </Text>
            </View>
          )}

          {isCancelled && (
            <View style={[styles.infoBox, { backgroundColor: "#ef444410", borderColor: "#ef444440" }]}>
              <Ionicons name="close-circle-outline" size={16} color="#ef4444" />
              <Text style={[styles.infoText, { color: "#ef4444" }]}>This application has been cancelled</Text>
            </View>
          )}

          <View style={styles.cardFooter}>
            {!isCancelled ? (
              <>
                {isOffered && !offerExpired ? (
                  <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
                    <TouchableOpacity
                      style={[styles.acceptButton, { backgroundColor: colors.primary, flex: 1 }]}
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
                          <Text style={styles.rejectButtonText}>Reject</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : isAccepted ? (
                  <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
                    <TouchableOpacity
                      style={[styles.paymentButton, { backgroundColor: "#f59e0b", flex: 1 }]}
                      onPress={() => {
                        router.push({
                          pathname: "/(tenant)/Payment",
                          params: {
                            applicationId: item.id.toString(),
                          },
                        });
                      }}
                    >
                      <Ionicons name="card-outline" size={16} color="#fff" />
                      <Text style={styles.paymentButtonText}>Make Payment</Text>
                    </TouchableOpacity>
                    {item.has_contract && (
                      <TouchableOpacity
                        style={[styles.downloadButton, { backgroundColor: colors.primary, flex: 1 }]}
                        onPress={() => downloadContract(item.contract_id, item.hostel_name)}
                      >
                        <Ionicons name="download-outline" size={16} color="#fff" />
                        <Text style={styles.paymentButtonText}>Contract</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : isPaid ? (
                  item.has_contract && (
                    <TouchableOpacity
                      style={[styles.downloadButton, { backgroundColor: colors.primary, flex: 1 }]}
                      onPress={() => downloadContract(item.contract_id, item.hostel_name)}
                    >
                      <Ionicons name="download-outline" size={16} color="#fff" />
                      <Text style={styles.paymentButtonText}>Download Contract</Text>
                    </TouchableOpacity>
                  )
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
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.textDark }]}>My Applications</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {filteredApplications.length} {filteredApplications.length === 1 ? "application" : "applications"}
          </Text>
        </View>
      </View>

      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
        style={styles.filterScrollView}
      >
        {["all", "pending", "offered", "accepted", "paid", "rejected", "expired", "cancelled"].map((status) => (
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
              {getStatusDisplayName(status)}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => router.push("/(tenant)/Groupsearch")}
        style={{ alignSelf: "flex-start", padding: 12, marginHorizontal: 16 }}
      >
        <Text style={{ color: colors.primary, fontWeight: "600" }}>Group applications</Text>
      </TouchableOpacity>

      {/* Status Description */}
      <View style={[styles.descriptionBox, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
        <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
        <Text style={[styles.descriptionText, { color: colors.textDark }]}>
          {statusDescriptions[filterStatus]}
        </Text>
      </View>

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
            <Text style={[styles.modalTitle, { color: colors.textDark }]}>Reject Offer</Text>
            <Text style={[styles.modalSubtitle, { color: colors.textMuted }]}>
              Tell the landlord why you're rejecting this offer (optional)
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
                    Reject
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <BottomNav />
    </View>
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
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  filterTab: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 4,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: "500",
  },
  descriptionBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
  },
  descriptionText: {
    fontSize: 13,
    fontWeight: "500",
    flex: 1,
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
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 8,
  },
  imagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    overflow: 'hidden',
    flexShrink: 0,
  },
  hostelImage: {
    width: '100%',
    height: '100%',
  },
  hostelInfo: {
    flex: 1,
    marginRight: 8,
  },
  hostelName: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 4,
  },
  hostelLocation: {
    fontSize: 12,
    marginTop: 2,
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
  },
  statusText: {
    fontSize: 12,
    fontWeight: "600",
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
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
    gap: 8,
  },
  detailText: {
    fontSize: 13,
  },
  cardFooter: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
    flex: 1,
    justifyContent: "center",
  },
  viewButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  cancelButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    gap: 4,
    flex: 1,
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
  paymentButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 8,
    minHeight: 48,
  },
  downloadButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 8,
    minHeight: 48,
  },
  paymentButtonText: {
    color: "#fff",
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
    flex: 1,
    justifyContent: "center",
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
    paddingBottom: 32,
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
    height: 120,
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
