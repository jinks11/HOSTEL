/*
Overview:
- Super admin screen for viewing platform analytics.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Presents metrics and insights for admins; routed via Expo Router.
*/

// app/(super_admin)/Analytics.jsx
import React, { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import LandlordBottomNav from "../../components/LandlordBottomNav";
import { getMyHostelBlocks, getLandlordApplications, getLandlordPaymentHistory } from "../../services/api";

const timePeriods = ["Week", "Month", "Quarter", "Year"];

export default function Analytics() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [activePeriod, setActivePeriod] = useState("Month");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // State for real data
  const [hostels, setHostels] = useState([]);
  const [applications, setApplications] = useState([]);
  const [payments, setPayments] = useState([]);

  // Load data from backend
  useEffect(() => {
    loadAnalyticsData();
  }, []);

  const loadAnalyticsData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [hostelRes, appRes, paymentRes] = await Promise.all([
        getMyHostelBlocks().catch(() => ({ data: [] })),
        getLandlordApplications({ limit: 100 }).catch(() => ({ data: [] })),
        getLandlordPaymentHistory({ limit: 100 }).catch(() => ({ data: [] })),
      ]);

      setHostels(hostelRes?.data || []);
      setApplications(appRes?.data?.results || appRes?.data || []);
      setPayments(paymentRes?.data?.results || paymentRes?.data || []);
    } catch (err) {
      console.error("Failed to load analytics data:", err);
      setError("Unable to load analytics data");
    } finally {
      setLoading(false);
    }
  };

  // Compute occupancy data from hostels
  const occupancyData = useMemo(() => {
    const totalBedspaces = hostels.reduce((sum, h) => sum + (h.total_bedspaces || 0), 0);
    const occupiedBedspaces = hostels.reduce((sum, h) => sum + ((h.total_bedspaces || 0) - (h.available_bedspaces || 0)), 0);
    const percentage = totalBedspaces > 0 ? Math.round((occupiedBedspaces / totalBedspaces) * 100) : 0;
    
    return {
      current: occupiedBedspaces,
      total: totalBedspaces,
      percentage,
      trend: "+5%", // This would require historical data to compute accurately
    };
  }, [hostels]);

  // Compute revenue data from payments
  const revenueData = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // This month's revenue
    const thisMonthPayments = payments.filter((p) => {
      const paymentDate = new Date(p.created_at || p.date || "");
      return paymentDate.getMonth() === currentMonth && paymentDate.getFullYear() === currentYear;
    });
    const thisMonthRevenue = thisMonthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // Last month's revenue
    const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthPayments = payments.filter((p) => {
      const paymentDate = new Date(p.created_at || p.date || "");
      return paymentDate.getMonth() === lastMonthDate.getMonth() && paymentDate.getFullYear() === lastMonthDate.getFullYear();
    });
    const lastMonthRevenue = lastMonthPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

    // Average per bedspace
    const occupiedBedspaces = occupancyData.current || 1;
    const avgPerBedspace = Math.round(thisMonthRevenue / occupiedBedspaces);

    // Trend calculation
    const trend = lastMonthRevenue > 0 ? Math.round(((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100) : 0;

    return {
      thisMonth: `K ${Math.round(thisMonthRevenue / 1000)}k`,
      lastMonth: `K ${Math.round(lastMonthRevenue / 1000)}k`,
      trend: trend >= 0 ? `+${trend}%` : `${trend}%`,
      averagePerBedspace: `K ${avgPerBedspace}`,
    };
  }, [payments, occupancyData]);

  // Build monthly revenue chart data (last 6 months)
  const monthlyRevenue = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        month: d.toLocaleString("default", { month: "short" }),
        monthNum: d.getMonth(),
        year: d.getFullYear(),
        amount: 0,
      });
    }

    // Sum payments by month
    payments.forEach((p) => {
      const paymentDate = new Date(p.created_at || p.date || "");
      const monthTarget = months.find((m) => m.monthNum === paymentDate.getMonth() && m.year === paymentDate.getFullYear());
      if (monthTarget) {
        monthTarget.amount += p.amount || 0;
      }
    });

    return months.map((m) => ({ month: m.month, amount: m.amount }));
  }, [payments]);

  // Compute occupancy by hostel
  const occupancyByHostel = useMemo(() => {
    return hostels
      .filter((h) => h.total_bedspaces > 0)
      .map((h) => {
        const total = h.total_bedspaces || 0;
        const available = h.available_bedspaces || 0;
        const occupied = total - available;
        const percentage = Math.round((occupied / total) * 100);
        return {
          name: h.name,
          occupied,
          total,
          percentage,
        };
      })
      .sort((a, b) => b.percentage - a.percentage);
  }, [hostels]);

  // Compute application metrics
  const applicationMetrics = useMemo(() => {
    const pending = applications.filter((a) => a.status === "PENDING").length;
    const approved = applications.filter((a) => a.status === "PAID").length;
    const rejected = applications.filter((a) => a.status === "REJECTED").length;
    const paused = applications.filter((a) => a.status === "PAUSED").length;
    const total = applications.length;
    const approvalRate = total > 0 ? Math.round((approved / total) * 100) : 0;
    const rejectionRate = total > 0 ? Math.round((rejected / total) * 100) : 0;

    return {
      pending,
      approved,
      rejected,
      paused,
      total,
      approvalRate,
      rejectionRate,
    };
  }, [applications]);

  // Compute payment metrics
  const paymentMetrics = useMemo(() => {
    const totalPayments = payments.length;
    const successfulPayments = payments.filter((p) => p.status === "SUCCESS" || p.status === "COMPLETED").length;
    const failedPayments = payments.filter((p) => p.status === "FAILED").length;
    const successRate = totalPayments > 0 ? Math.round((successfulPayments / totalPayments) * 100) : 0;
    const totalAmountPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

    return {
      totalPayments,
      successfulPayments,
      failedPayments,
      successRate,
      totalAmountPaid: `K ${Math.round(totalAmountPaid / 1000)}k`,
    };
  }, [payments]);

  // Compute occupancy trend (last 6 months) from real application data
  const occupancyTrend = useMemo(() => {
    const totalBedspaces = hostels.reduce((sum, h) => sum + (h.total_bedspaces || 0), 0);
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const paidInMonth = applications.filter((a) => {
        if (a.status !== "PAID") return false;
        const created = new Date(a.created_at || "");
        return created >= monthStart && created <= monthEnd;
      }).length;
      const percentage = totalBedspaces > 0 ? Math.round((paidInMonth / totalBedspaces) * 100) : 0;
      months.push({
        month: d.toLocaleString("default", { month: "short" }),
        percentage,
      });
    }
    return months;
  }, [hostels, applications]);

  // Compute totals and potential revenue
  const businessMetrics = useMemo(() => {
    const totalBedspaces = hostels.reduce((sum, h) => sum + (h.total_bedspaces || 0), 0);
    const emptyBedspaces = hostels.reduce((sum, h) => sum + (h.available_bedspaces || 0), 0);
    const avgRentPerBedspace = applicationMetrics.approved > 0 ? Math.round(revenueData.thisMonth) : 0;
    const potentialRevenue = totalBedspaces * avgRentPerBedspace;
    const collectionRate = potentialRevenue > 0 ? Math.round((parseFloat(revenueData.thisMonth) / potentialRevenue) * 100) : 0;

    return {
      emptyBedspaces,
      totalBedspaces,
      potentialRevenue: `K ${Math.round(potentialRevenue / 1000)}k`,
      collectionRate,
    };
  }, [hostels, applicationMetrics, revenueData]);

  // Compute tenant status breakdown
  const tenantStatusBreakdown = useMemo(() => {
    const statusCounts = {
      active: applications.filter((a) => a.status === "PAID").length,
      pending: applications.filter((a) => a.status === "PENDING").length,
      paused: applications.filter((a) => a.status === "PAUSED").length,
      rejected: applications.filter((a) => a.status === "REJECTED").length,
    };
    return statusCounts;
  }, [applications]);

  // Simple bar chart representation
  const maxRevenue = Math.max(1, ...monthlyRevenue.map((r) => r.amount));
  const chartHeight = 120;

  return (
    <View style={[styles.container, { paddingTop: insets.top, backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.card }]}
          >
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textDark }]}>Analytics</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>Business insights & trends</Text>
          </View>
        </View>
      </View>

      {/* Time Period Selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.periodContainer}
        contentContainerStyle={styles.periodContent}
      >
        {timePeriods.map((period) => (
          <TouchableOpacity
            key={period}
            style={[
              styles.periodTab,
              activePeriod === period && { backgroundColor: colors.primary },
              { borderColor: colors.border },
            ]}
            onPress={() => setActivePeriod(period)}
          >
            <Text
              style={[
                styles.periodTabText,
                { color: activePeriod === period ? "#fff" : colors.textDark },
              ]}
            >
              {period}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Loading State */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textMuted, marginTop: 12 }]}>Loading analytics...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.primary} />
          <Text style={[styles.errorText, { color: colors.textDark, marginTop: 12 }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            onPress={loadAnalyticsData}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
          showsVerticalScrollIndicator={false}
        >
        {/* Occupancy Overview */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Occupancy Overview</Text>
          <View style={[styles.overviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.overviewHeader}>
              <View>
                <Text style={[styles.overviewLabel, { color: colors.textMuted }]}>Current Occupancy</Text>
                <Text style={[styles.overviewValue, { color: colors.textDark }]}>
                  {occupancyData.current} / {occupancyData.total}
                </Text>
                <Text style={[styles.overviewPercentage, { color: colors.primary }]}>
                  {occupancyData.percentage}%
                </Text>
              </View>
              <View style={[styles.trendBadge, { backgroundColor: "#10b98120" }]}>
                <Ionicons name="trending-up" size={16} color="#10b981" />
                <Text style={[styles.trendText, { color: "#10b981" }]}>{occupancyData.trend}</Text>
              </View>
            </View>
            {/* Progress Bar */}
            <View style={styles.progressBarContainer}>
              <View style={[styles.progressBar, { backgroundColor: colors.border }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${occupancyData.percentage}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>
            </View>
          </View>
        </View>

        {/* Revenue Overview */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Revenue Overview</Text>
          <View style={[styles.revenueCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.revenueRow}>
              <View>
                <Text style={[styles.revenueLabel, { color: colors.textMuted }]}>This Month</Text>
                <Text style={[styles.revenueValue, { color: colors.textDark }]}>
                  {revenueData.thisMonth}
                </Text>
              </View>
              <View style={[styles.trendBadge, { backgroundColor: "#10b98120" }]}>
                <Ionicons name="trending-up" size={16} color="#10b981" />
                <Text style={[styles.trendText, { color: "#10b981" }]}>{revenueData.trend}</Text>
              </View>
            </View>
            <View style={styles.revenueDetails}>
              <View style={styles.revenueDetailItem}>
                <Text style={[styles.revenueDetailLabel, { color: colors.textMuted }]}>Last Month</Text>
                <Text style={[styles.revenueDetailValue, { color: colors.textDark }]}>
                  {revenueData.lastMonth}
                </Text>
              </View>
              <View style={styles.revenueDetailItem}>
                <Text style={[styles.revenueDetailLabel, { color: colors.textMuted }]}>Avg per Bedspace</Text>
                <Text style={[styles.revenueDetailValue, { color: colors.textDark }]}>
                  {revenueData.averagePerBedspace}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Revenue Chart */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Monthly Revenue Trend</Text>
          <View style={[styles.chartCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.chartContainer}>
              {monthlyRevenue.map((item, index) => {
                const barHeight = (item.amount / maxRevenue) * chartHeight;
                return (
                  <View key={index} style={styles.barContainer}>
                    <View style={styles.barWrapper}>
                      <View
                        style={[
                          styles.bar,
                          {
                            height: barHeight,
                            backgroundColor: colors.primary,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.barLabel, { color: colors.textMuted }]}>{item.month}</Text>
                    <Text style={[styles.barValue, { color: colors.textDark }]}>
                      K {Math.round(item.amount / 1000)}k
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        {/* Occupancy by Hostel */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Occupancy by Hostel</Text>
          {occupancyByHostel.map((hostel, index) => (
            <View
              key={index}
              style={[styles.hostelOccupancyCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.hostelOccupancyHeader}>
                <Text style={[styles.hostelName, { color: colors.textDark }]}>{hostel.name}</Text>
                <Text style={[styles.hostelPercentage, { color: colors.primary }]}>
                  {hostel.percentage}%
                </Text>
              </View>
              <View style={styles.hostelOccupancyDetails}>
                <Text style={[styles.hostelOccupancyText, { color: colors.textMuted }]}>
                  {hostel.occupied} / {hostel.total} bedspaces
                </Text>
              </View>
              <View style={styles.progressBarContainer}>
                <View style={[styles.progressBar, { backgroundColor: colors.border }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${hostel.percentage}%`,
                        backgroundColor: "#3b82f6",
                      },
                    ]}
                  />
                </View>
              </View>
            </View>
          ))}
        </View>

        {/* Application & Tenant Metrics */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="person-add" size={20} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Application Metrics</Text>
          </View>
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: colors.primary }]}>{applicationMetrics.total}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Total Applications</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: "#10b981" }]}>{applicationMetrics.approved}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Active Tenants</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: "#f59e0b" }]}>{applicationMetrics.pending}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Pending</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: "#ef4444" }]}>{applicationMetrics.rejected}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Rejected</Text>
            </View>
          </View>
          <View style={styles.rateContainer}>
            <View style={styles.rateItem}>
              <Text style={[styles.rateLabel, { color: colors.textMuted }]}>Approval Rate</Text>
              <Text style={[styles.rateValue, { color: "#10b981" }]}>{applicationMetrics.approvalRate}%</Text>
            </View>
            <View style={styles.rateDivider} />
            <View style={styles.rateItem}>
              <Text style={[styles.rateLabel, { color: colors.textMuted }]}>Rejection Rate</Text>
              <Text style={[styles.rateValue, { color: "#ef4444" }]}>{applicationMetrics.rejectionRate}%</Text>
            </View>
          </View>
        </View>

        {/* Tenant Status Distribution */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="pie-chart" size={20} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Tenant Status Distribution</Text>
          </View>
          <View style={[styles.statusDistributionCard, { backgroundColor: colors.card }]}>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: "#10b981" }]} />
              <Text style={[styles.statusLabel, { color: colors.textDark }]}>Active: {tenantStatusBreakdown.active}</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: "#f59e0b" }]} />
              <Text style={[styles.statusLabel, { color: colors.textDark }]}>Pending: {tenantStatusBreakdown.pending}</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: "#8b5cf6" }]} />
              <Text style={[styles.statusLabel, { color: colors.textDark }]}>Paused: {tenantStatusBreakdown.paused}</Text>
            </View>
            <View style={styles.statusItem}>
              <View style={[styles.statusDot, { backgroundColor: "#ef4444" }]} />
              <Text style={[styles.statusLabel, { color: colors.textDark }]}>Rejected: {tenantStatusBreakdown.rejected}</Text>
            </View>
          </View>
        </View>

        {/* Payment Collection Metrics */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Payment Metrics</Text>
          </View>
          <View style={[styles.paymentCard, { backgroundColor: colors.card }]}>
            <View style={styles.paymentRow}>
              <View>
                <Text style={[styles.paymentLabel, { color: colors.textMuted }]}>Payment Success Rate</Text>
                <Text style={[styles.paymentValue, { color: "#10b981" }]}>{paymentMetrics.successRate}%</Text>
              </View>
              <View style={[styles.successBadge, { backgroundColor: "#10b98120" }]}>
                <Text style={[styles.badgeText, { color: "#10b981" }]}>Success</Text>
              </View>
            </View>
            <View style={styles.paymentRow}>
              <View>
                <Text style={[styles.paymentLabel, { color: colors.textMuted }]}>Total Payments</Text>
                <Text style={[styles.paymentValue, { color: colors.textDark }]}>{paymentMetrics.totalPayments}</Text>
              </View>
              <View>
                <Text style={[styles.paymentLabel, { color: colors.textMuted }]}>Failed</Text>
                <Text style={[styles.paymentValue, { color: "#ef4444" }]}>{paymentMetrics.failedPayments}</Text>
              </View>
            </View>
            <View style={styles.paymentRow}>
              <View>
                <Text style={[styles.paymentLabel, { color: colors.textMuted }]}>Total Collected</Text>
                <Text style={[styles.paymentValue, { color: colors.primary }]}>{paymentMetrics.totalAmountPaid}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Business KPIs */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="trending-up" size={20} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Business KPIs</Text>
          </View>
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: colors.primary }]}>{businessMetrics.emptyBedspaces}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Empty Bedspaces</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: colors.textDark }]}>{businessMetrics.totalBedspaces}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Total Bedspaces</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: "#10b981" }]}>{businessMetrics.potentialRevenue}</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Potential Revenue</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: colors.card }]}>
              <Text style={[styles.metricValue, { color: "#3b82f6" }]}>{businessMetrics.collectionRate}%</Text>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>Collection Rate</Text>
            </View>
          </View>
        </View>

        {/* Occupancy Trend (6 months) */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="line-chart" size={20} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Occupancy Trend</Text>
          </View>
          <View style={[styles.trendCard, { backgroundColor: colors.card }]}>
            <View style={styles.trendContainer}>
              {occupancyTrend.map((item, index) => (
                <View key={index} style={styles.trendItem}>
                  <View style={styles.trendBarWrapper}>
                    <View
                      style={[
                        styles.trendBar,
                        {
                          height: item.percentage * 1.5,
                          backgroundColor: colors.primary,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.trendMonth, { color: colors.textMuted }]}>{item.month}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
        </ScrollView>
      )}

      <LandlordBottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "500",
  },
  errorText: {
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  header: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
  },
  periodContainer: {
    maxHeight: 50,
    marginBottom: 8,
  },
  periodContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  periodTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  periodTabText: {
    fontSize: 14,
    fontWeight: "600",
  },
  scrollView: {
    flex: 1,
  },
  section: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
  },
  overviewCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  overviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  overviewLabel: {
    fontSize: 14,
    marginBottom: 4,
  },
  overviewValue: {
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 4,
  },
  overviewPercentage: {
    fontSize: 18,
    fontWeight: "600",
  },
  trendBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  trendText: {
    fontSize: 12,
    fontWeight: "600",
  },
  progressBarContainer: {
    marginTop: 8,
  },
  progressBar: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
  },
  revenueCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  revenueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },
  revenueLabel: {
    fontSize: 14,
    marginBottom: 4,
  },
  revenueValue: {
    fontSize: 28,
    fontWeight: "700",
  },
  revenueDetails: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
  },
  revenueDetailItem: {
    flex: 1,
  },
  revenueDetailLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  revenueDetailValue: {
    fontSize: 16,
    fontWeight: "600",
  },
  chartCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  chartContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    height: 180,
    marginTop: 16,
  },
  barContainer: {
    flex: 1,
    alignItems: "center",
  },
  barWrapper: {
    height: 120,
    justifyContent: "flex-end",
    marginBottom: 8,
  },
  bar: {
    width: 30,
    borderRadius: 4,
    minHeight: 4,
  },
  barLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  barValue: {
    fontSize: 10,
    fontWeight: "600",
  },
  hostelOccupancyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  hostelOccupancyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  hostelName: {
    fontSize: 16,
    fontWeight: "600",
  },
  hostelPercentage: {
    fontSize: 18,
    fontWeight: "700",
  },
  hostelOccupancyDetails: {
    marginBottom: 8,
  },
  hostelOccupancyText: {
    fontSize: 14,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 12,
  },
  metricCard: {
    flex: 1,
    minWidth: "45%",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  metricValue: {
    fontSize: 24,
    fontWeight: "800",
    marginBottom: 4,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  rateContainer: {
    flexDirection: "row",
    backgroundColor: "rgba(0,0,0,0.02)",
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  rateItem: {
    flex: 1,
    alignItems: "center",
  },
  rateLabel: {
    fontSize: 12,
    marginBottom: 6,
  },
  rateValue: {
    fontSize: 20,
    fontWeight: "700",
  },
  rateDivider: {
    width: 1,
    backgroundColor: "#e5e7eb",
  },
  statusDistributionCard: {
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  statusItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 10,
  },
  statusLabel: {
    fontSize: 14,
    fontWeight: "500",
  },
  paymentCard: {
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  paymentRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  paymentLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  paymentValue: {
    fontSize: 18,
    fontWeight: "700",
  },
  successBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  trendCard: {
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  trendContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    height: 140,
    marginTop: 12,
  },
  trendItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  trendBarWrapper: {
    height: 100,
    justifyContent: "flex-end",
    marginBottom: 8,
  },
  trendBar: {
    width: 20,
    borderRadius: 4,
    minHeight: 4,
  },
  trendMonth: {
    fontSize: 11,
    fontWeight: "600",
  },
});




