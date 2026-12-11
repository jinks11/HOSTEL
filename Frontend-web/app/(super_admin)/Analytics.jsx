/**
 * @fileoverview Landlord Analytics screen (`/(super_admin)/Analytics`).
 * Computes real occupancy across owned hostel blocks and displays monthly/yearly
 * revenue breakdowns from `/apply/api/reports/financial/`.
 */

import React, { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { useAvailabilityRefresh } from "../../components/useForegroundRefresh";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import ResponsiveShell from "../../components/ResponsiveShell";
import { getMyHostelBlocks, getFinancialReport } from "../../lib/api";

export default function Analytics() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [period, setPeriod] = useState("monthly");
  const [hostels, setHostels] = useState([]);
  useAvailabilityRefresh(async (isCurrent) => {
    const { data } = await getMyHostelBlocks();
    if (isCurrent()) setHostels(data?.results || data || []);
  });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = useCallback(
    async (isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        const [hostelRes, repRes] = await Promise.all([
          getMyHostelBlocks().catch(() => ({ data: [] })),
          getFinancialReport({ period }).catch(() => ({ data: null })),
        ]);
        const h = hostelRes?.data?.results || hostelRes?.data || [];
        setHostels(Array.isArray(h) ? h : []);
        setReport(repRes?.data || null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period]
  );

  useFocusEffect(useCallback(() => {
    loadAnalytics();
  }, [loadAnalytics]));

  const occupancySummary = useMemo(() => {
    let total = 0;
    let occupied = 0;
    const perHostel = hostels.map((h) => {
      const t = Number(h.total_bedspaces || 0);
      const a = Number(h.available_bedspaces ?? 0);
      const o = Number(h.occupied_bedspaces ?? Math.max(0, t - a));
      total += t;
      occupied += o;
      return {
        id: h.id,
        name: h.name,
        occupied: o,
        offers: Number(h.outstanding_offers ?? 0),
        signed: Number(h.signed_awaiting_payment ?? 0),
        open: h.available_after_offers == null ? null : Number(h.available_after_offers),
        total: t,
        percentage: t > 0 ? Math.round((o / t) * 100) : 0,
      };
    });

    return {
      current: occupied,
      open: perHostel.length > 0 && perHostel.every((hostel) => hostel.open !== null)
        ? perHostel.reduce((sum, hostel) => sum + hostel.open, 0)
        : null,
      total,
      percentage: total > 0 ? Math.round((occupied / total) * 100) : 0,
      perHostel,
    };
  }, [hostels]);

  const chartBars = useMemo(() => {
    const entries = report?.breakdown_by_period || [];
    if (!entries.length) return [];
    const maxAmt = Math.max(
      1,
      ...entries.map((e) => Number(e.total_amount || 0))
    );
    return entries.map((e, idx) => {
      const d = e.period ? new Date(e.period) : null;
      const label =
        d && !Number.isNaN(d.getTime())
          ? period === "yearly"
            ? String(d.getFullYear())
            : d.toLocaleString("en-US", { month: "short" })
          : `#${idx + 1}`;
      const amount = Number(e.total_amount || 0);
      return { label, amount, pct: amount / maxAmt };
    });
  }, [report, period]);

  const totalRevenue = Number(report?.summary?.total_revenue || 0);
  const totalPayments = Number(report?.summary?.total_payments || 0);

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
              Insights
            </Text>
            <Text style={[styles.title, { color: colors.textDark }]}>
              Analytics
            </Text>
          </View>
          <View style={styles.periodRow}>
            {["monthly", "yearly"].map((p) => {
              const active = period === p;
              return (
                <TouchableOpacity
                  key={p}
                  style={[
                    styles.periodChip,
                    {
                      backgroundColor: active ? colors.primary : colors.card,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => setPeriod(p)}
                >
                  <Text
                    style={{
                      color: active ? "#fff" : colors.textDark,
                      fontWeight: "700",
                      fontSize: 12,
                    }}
                  >
                    {p === "monthly" ? "Monthly" : "Yearly"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadAnalytics(true)}
                tintColor={colors.primary}
              />
            }
          >
            {/* Occupancy Overview */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
                Occupancy Overview
              </Text>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.overviewHeader}>
                  <View>
                    <Text
                      style={[styles.overviewLabel, { color: colors.textMuted }]}
                    >
                      Paid bedspaces
                    </Text>
                    <Text
                      style={[styles.overviewValue, { color: colors.textDark }]}
                    >
                      {occupancySummary.current} / {occupancySummary.total}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.overviewPercentage,
                      { color: colors.primary },
                    ]}
                  >
                    {occupancySummary.percentage}%
                  </Text>
                </View>

                <View
                  style={[styles.progressBar, { backgroundColor: colors.border }]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${occupancySummary.percentage}%`,
                        backgroundColor: colors.primary,
                      },
                    ]}
                  />
                </View>
                {occupancySummary.open !== null && (
                  <Text style={{ color: colors.textMuted, marginTop: 10 }}>
                    {occupancySummary.open} bedspaces open after offers and signed contracts
                  </Text>
                )}
              </View>
            </View>

            {/* Revenue Overview */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
                Revenue Overview
              </Text>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.overviewHeader}>
                  <View>
                    <Text
                      style={[styles.overviewLabel, { color: colors.textMuted }]}
                    >
                      Total Collected ({report?.year || new Date().getFullYear()})
                    </Text>
                    <Text
                      style={[styles.overviewValue, { color: colors.textDark }]}
                    >
                      K {totalRevenue.toLocaleString()}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: "#10b98120" },
                    ]}
                  >
                    <Text style={{ color: "#10b981", fontWeight: "700", fontSize: 12 }}>
                      {totalPayments} payment(s)
                    </Text>
                  </View>
                </View>

                {chartBars.length > 0 ? (
                  <View style={styles.chartRow}>
                    {chartBars.map((bar, idx) => (
                      <View key={idx} style={styles.chartCol}>
                        <View style={styles.chartTrack}>
                          <View
                            style={[
                              styles.chartBar,
                              {
                                height: Math.max(8, bar.pct * 100),
                                backgroundColor: colors.primary,
                              },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            styles.chartLabel,
                            { color: colors.textMuted },
                          ]}
                        >
                          {bar.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text
                    style={[styles.emptyHint, { color: colors.textMuted }]}
                  >
                    No completed payments in this period yet.
                  </Text>
                )}
              </View>
            </View>

            {/* Occupancy by Property */}
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>
                Occupancy by Property
              </Text>
              {occupancySummary.perHostel.length === 0 ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ color: colors.textMuted }}>
                    No properties found.
                  </Text>
                </View>
              ) : (
                occupancySummary.perHostel.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.hostelCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.hostelTop}>
                      <Text
                        style={[styles.hostelName, { color: colors.textDark }]}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={[styles.hostelPct, { color: colors.primary }]}
                      >
                        {item.occupied}/{item.total} ({item.percentage}%)
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.progressBar,
                        { backgroundColor: colors.border },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${item.percentage}%`,
                            backgroundColor:
                              item.occupied === 0 ? "#10b981" : colors.primary,
                          },
                        ]}
                      />
                    </View>
                    {item.open !== null && (
                      <Text style={{ color: colors.textMuted, marginTop: 8 }}>
                        {item.open} open / {item.offers} outstanding offers / {item.signed} signed awaiting payment
                      </Text>
                    )}
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        )}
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
    paddingBottom: 16,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  title: { fontSize: 26, fontWeight: "800" },
  periodRow: { flexDirection: "row", gap: 8 },
  periodChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  section: { paddingHorizontal: 20, marginBottom: 22 },
  sectionTitle: { fontSize: 17, fontWeight: "800", marginBottom: 10 },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
  },
  overviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  overviewLabel: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  overviewValue: { fontSize: 24, fontWeight: "800" },
  overviewPercentage: { fontSize: 24, fontWeight: "800" },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  progressBar: { height: 8, borderRadius: 4, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 4 },
  chartRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-end",
    height: 130,
    marginTop: 8,
  },
  chartCol: { alignItems: "center", flex: 1 },
  chartTrack: { height: 100, justifyContent: "flex-end" },
  chartBar: { width: 18, borderRadius: 6 },
  chartLabel: { fontSize: 11, fontWeight: "700", marginTop: 8 },
  emptyHint: { fontSize: 13, marginTop: 6 },
  hostelCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  hostelTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  hostelName: { fontSize: 15, fontWeight: "700" },
  hostelPct: { fontSize: 13, fontWeight: "700" },
});
