/**
 * @fileoverview Landlord Payments & Financial History screen (`/(super_admin)/Payments`).
 * Displays real-time revenue summaries from `/apply/api/reports/financial/` and
 * immutable payment audit records from `/api/payments/landlord/history/`.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useForegroundRefresh } from "../../components/useForegroundRefresh";
import {
  getLandlordPaymentHistory,
  getFinancialReport,
  getRentDueReport,
} from "../../lib/api";
import { showAlert } from "../../lib/dialogs";

const STATUS_FILTERS = ["all", "success", "pending", "processing", "failed"];

const RENT_STATUS = {
  paid: { label: "Paid", color: "#15803d" },
  due: { label: "Due", color: "#a16207" },
  overdue: { label: "Overdue", color: "#dc2626" },
  expired: { label: "Expired", color: "#64748b" },
};

function formatRent(amount) {
  return `K ${Number(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const METHOD_LABELS = {
  mtn_momo: "MTN MoMo",
  airtel_money: "Airtel Money",
  zamtel_kwacha: "Zamtel Kwacha",
  bank_transfer: "Bank Transfer",
  card: "Card Payment",
};

function getStatusColor(status) {
  switch ((status || "").toLowerCase()) {
    case "success":
      return { bg: "#10b98118", text: "#10b981", label: "Paid" };
    case "pending":
    case "processing":
      return { bg: "#f59e0b18", text: "#f59e0b", label: status };
    case "refunded":
      return { bg: "#3b82f618", text: "#3b82f6", label: "Refunded" };
    default:
      return { bg: "#ef444418", text: "#ef4444", label: status || "Failed" };
  }
}

export default function Payments() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [payments, setPayments] = useState([]);
  const [report, setReport] = useState(null);
  const [rentReport, setRentReport] = useState(null);
  const [showRent, setShowRent] = useState(false);
  const [rentFilter, setRentFilter] = useState("all");
  const [rentError, setRentError] = useState(false);

  const loadRentReport = useCallback(async (isCurrent = () => true) => {
    try {
      const { data } = await getRentDueReport();
      if (!isCurrent()) return;
      setRentReport(data);
      setRentError(false);
    } catch {
      if (isCurrent()) setRentError(true);
    }
  }, []);

  useForegroundRefresh(loadRentReport, { enabled: showRent });
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPayments = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const [histRes, repRes] = await Promise.all([
        getLandlordPaymentHistory().catch(() => ({ data: [] })),
        getFinancialReport({ period: "monthly" }).catch(() => ({ data: null })),
        loadRentReport(),
      ]);

      const raw = histRes?.data?.results || histRes?.data || [];
      setPayments(Array.isArray(raw) ? raw : []);
      setReport(repRes?.data || null);
    } catch (e) {
      console.error("Failed to load payment history:", e);
      showAlert("Error", "Unable to load payment records.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadRentReport]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const filteredPayments = useMemo(() => {
    if (statusFilter === "all") return payments;
    return payments.filter(
      (p) => (p.status || "").toLowerCase() === statusFilter
    );
  }, [payments, statusFilter]);

  const rentRows = rentReport?.tenants ?? [];
  const filteredRent = rentFilter === "all" ? rentRows : rentRows.filter((item) => item.rent_status === rentFilter);

  const summaryStats = useMemo(() => {
    const totalRevenue = Number(report?.summary?.total_revenue || 0);
    const totalSuccessCount = Number(report?.summary?.total_payments || 0);
    const pendingSum = payments
      .filter((p) => ["pending", "processing"].includes((p.status || "").toLowerCase()))
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);

    return [
      {
        id: "revenue",
        label: "Total Revenue (YTD)",
        value: `K ${totalRevenue.toLocaleString()}`,
        icon: "wallet-outline",
        color: "#10b981",
      },
      {
        id: "pending",
        label: "Pending / Processing",
        value: `K ${pendingSum.toLocaleString()}`,
        icon: "time-outline",
        color: "#f59e0b",
      },
      {
        id: "count",
        label: "Completed Payments",
        value: String(totalSuccessCount),
        icon: "checkmark-done-outline",
        color: "#3b82f6",
      },
    ];
  }, [report, payments]);

  const renderHeader = () => (
    <View>
      <View style={styles.headerContainer}>
        <View>
          <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
            Financials
          </Text>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>
            Payments & Audit Log
          </Text>
        </View>
        <TouchableOpacity
          style={[
            styles.actionBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          onPress={() => loadPayments(true)}
        >
          <Ionicons name="reload" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Audit Notice */}
      <View
        style={[
          styles.auditNotice,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
        <Text style={[styles.auditNoticeText, { color: colors.textMuted }]}>
          Payment transactions are read-only audit records.
        </Text>
      </View>

      {/* Summary Cards */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.statsList}
      >
        {summaryStats.map((item) => (
          <View
            key={item.id}
            style={[
              styles.statCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: item.color + "18" },
              ]}
            >
              <Ionicons name={item.icon} size={20} color={item.color} />
            </View>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>
              {item.label}
            </Text>
            <Text style={[styles.statValue, { color: colors.textDark }]}>
              {item.value}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.filterRow, { flexDirection: "row", flexWrap: "wrap" }]}>
        {["Transactions", "Rent report"].map((label, index) => {
          const selected = showRent === Boolean(index);
          return (
            <TouchableOpacity
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.filterChip, {
                backgroundColor: selected ? colors.primary : colors.card,
                borderColor: selected ? colors.primary : colors.border,
              }]}
              onPress={() => setShowRent(Boolean(index))}
            >
              <Text style={[styles.filterText, { color: selected ? "#fff" : colors.textDark }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {showRent ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Rent report</Text>
            {rentReport && (
              <Text style={{ color: colors.textMuted }}>
                {rentReport.overdue_count} overdue · {formatRent(rentReport.total_outstanding)} outstanding
              </Text>
            )}
          </View>
          {rentError && (
            <Text accessibilityRole="alert" style={{ color: colors.error }}>
              {rentReport ? "Could not refresh the rent report. Showing the last successful result." : "Could not load the rent report."}
            </Text>
          )}
          <View style={[styles.filterRow, { flexDirection: "row", flexWrap: "wrap" }]}>
            {["all", "paid", "overdue", "due", "expired"].map((value) => (
              <TouchableOpacity key={value} accessibilityRole="button"
                accessibilityState={{ selected: rentFilter === value }}
                style={[styles.filterChip, {
                  backgroundColor: rentFilter === value ? colors.primary : colors.card,
                  borderColor: rentFilter === value ? colors.primary : colors.border,
                }]} onPress={() => setRentFilter(value)}>
                <Text style={[styles.filterText, { color: rentFilter === value ? colors.onPrimary : colors.textDark }]}>
                  {RENT_STATUS[value]?.label ?? "All rent"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st;
              return (
                <TouchableOpacity
                  key={st}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setStatusFilter(st)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: active ? "#fff" : colors.textMuted },
                    ]}
                  >
                    {st.charAt(0).toUpperCase() + st.slice(1)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
              Transactions ({filteredPayments.length})
            </Text>
          </View>
        </>
      )}
    </View>
  );

  const renderRentItem = ({ item }) => {
    const status = RENT_STATUS[item.rent_status] ?? RENT_STATUS.due;
    return (
      <View style={[styles.paymentCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.cardTop}>
          <View style={styles.tenantBox}>
            <Text style={[styles.tenantName, { color: colors.textDark }]}>{item.tenant_name}</Text>
            <Text style={[styles.hostelName, { color: colors.textMuted }]}>
              {item.hostel_block_name} · {item.renewal_id ? "Renewal" : "Initial rent"}
            </Text>
          </View>
          <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
        </View>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={{ color: colors.textDark }}>
          Rent {formatRent(item.amount_due)} ? Received {formatRent(item.amount_received)}
        </Text>
        <Text style={{ color: colors.textMuted }}>
          Outstanding {formatRent(item.outstanding_balance)}
          {item.due_date && ` ? Due ${new Date(item.due_date).toLocaleDateString()}`}
        </Text>
        {!!item.payment_references?.length && (
          <Text selectable style={{ color: colors.textMuted }}>Payment references: {item.payment_references.join(", ")}</Text>
        )}
      </View>
    );
  };

  const renderPaymentItem = ({ item }) => {
    const statusTheme = getStatusColor(item.status);
    const displayDate = item.paid_at || item.created_at;
    const formattedDate = displayDate
      ? new Date(displayDate).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "N/A";

    return (
      <View
        style={[
          styles.paymentCard,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.cardTop}>
          <View style={styles.tenantBox}>
            <Text style={[styles.tenantName, { color: colors.textDark }]}>
              {item.payer_name || item.payer_email || "Tenant"}
            </Text>
            <Text style={[styles.hostelName, { color: colors.textMuted }]}>
              {item.hostel_name || "Hostel"} • Ref: {item.reference}
            </Text>
          </View>
          <Text style={[styles.amountText, { color: colors.primary }]}>
            {item.currency || "ZMW"} {Number(item.amount || 0).toLocaleString()}
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.cardBottom}>
          <View style={styles.metaInfo}>
            <Ionicons
              name="calendar-outline"
              size={14}
              color={colors.textMuted}
            />
            <Text style={[styles.metaText, { color: colors.textMuted }]}>
              {formattedDate}
            </Text>
            <View style={[styles.dot, { backgroundColor: colors.border }]} />
            <Text style={[styles.metaText, { color: colors.textMuted }]}>
              {METHOD_LABELS[item.payment_method] || item.payment_method || "Payment"}
            </Text>
          </View>
          <View
            style={[styles.statusBadge, { backgroundColor: statusTheme.bg }]}
          >
            <Text style={[styles.statusText, { color: statusTheme.text }]}>
              {statusTheme.label}
            </Text>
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
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            key={showRent ? "rent" : "transactions"}
            data={showRent ? filteredRent : filteredPayments}
            renderItem={showRent ? renderRentItem : renderPaymentItem}
            keyExtractor={(item) => String(showRent ? `${item.contract_id}-${item.renewal_id || "initial"}` : item.id || item.reference)}
            ListHeaderComponent={renderHeader}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadPayments(true)}
                tintColor={colors.primary}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons
                  name="receipt-outline"
                  size={52}
                  color={colors.border}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {showRent
                    ? rentReport ? "No rent charges match this filter." : "Unable to load the rent report."
                    : "No payment transactions recorded yet."}
                </Text>
              </View>
            }
          />
        )}
      </View>
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  headerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  headerTitle: { fontSize: 26, fontWeight: "800" },
  actionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  auditNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  auditNoticeText: { fontSize: 12, fontWeight: "500" },
  statsList: { paddingHorizontal: 20, gap: 12, marginBottom: 18 },
  statCard: {
    minWidth: 165,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  statLabel: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  statValue: { fontSize: 18, fontWeight: "800" },
  filterRow: { paddingHorizontal: 20, gap: 8, marginBottom: 16 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterText: { fontSize: 13, fontWeight: "700" },
  sectionHeader: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 17, fontWeight: "700" },
  listContent: { paddingBottom: 120 },
  paymentCard: {
    marginHorizontal: 20,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  tenantBox: { flex: 1 },
  tenantName: { fontSize: 16, fontWeight: "700", marginBottom: 2 },
  hostelName: { fontSize: 12, fontWeight: "500" },
  amountText: { fontSize: 17, fontWeight: "800" },
  divider: { height: 1, width: "100%", marginVertical: 12 },
  cardBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  metaInfo: { flexDirection: "row", alignItems: "center" },
  metaText: { fontSize: 12, marginLeft: 4, fontWeight: "500" },
  dot: { width: 4, height: 4, borderRadius: 2, marginHorizontal: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  statusText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  emptyBox: { alignItems: "center", paddingTop: 60 },
  emptyText: { marginTop: 12, fontSize: 14, fontWeight: "600" },
});
