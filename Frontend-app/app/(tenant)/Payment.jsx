/*
Overview:
- Tenant screen for making or reviewing payments.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Handles payment UI, history, and actions; routed via Expo Router.
*/

import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { useTheme } from "../../contexts/ThemeContext";
import { getAuthToken, API_BASE, initiatePayment, verifyPayment } from "../../services/api";
import BottomNav from "../../components/BottomNav";

export default function Payment() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const params = useLocalSearchParams();
  const { applicationId, contractId } = params;

  const [loading, setLoading] = useState(true);
  const [contract, setContract] = useState(null);
  const [application, setApplication] = useState(null);
  const [payment, setPayment] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("bank_transfer");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [pendingReference, setPendingReference] = useState(null);

  useEffect(() => {
    fetchPaymentDetails();
  }, []);

  const fetchPaymentDetails = async () => {
    try {
      setLoading(true);
      const baseUrl = API_BASE || "http://localhost:8000";
      const token = await getAuthToken();

      console.log("📄 Fetching payment details for application:", applicationId);

      // Fetch application details first
      const appRes = await fetch(`${baseUrl}/apply/my-applications/`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (appRes.ok) {
        const applicationsData = await appRes.json();
        const app = Array.isArray(applicationsData)
          ? applicationsData.find((a) => a.id === parseInt(applicationId))
          : null;
        
        if (app) {
          console.log("✅ Found application:", app.id, "-", app.hostel_name);
          setApplication(app);

          // If we have a contract ID from the application, fetch it
          const activeContractId = contractId || app?.contract_id;
          
          if (activeContractId) {
            console.log("📜 Fetching contract:", activeContractId);
            const contractRes = await fetch(`${baseUrl}/apply/contracts/${activeContractId}/`, {
              headers: { Authorization: `Bearer ${token}` },
            });

            if (contractRes.ok) {
              const contractData = await contractRes.json();
              console.log("✅ Found contract:", contractData.id, "- Payment made:", contractData?.payment_made);
              setContract(contractData);
              
              // Try to fetch associated payment if contract has been paid
              if (contractData?.payment_made) {
                console.log("💰 Fetching payment records...");
                try {
                  const paymentsRes = await fetch(`${baseUrl}/api/payments/history/`, {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  
                  if (paymentsRes.ok) {
                    const paymentsData = await paymentsRes.json();
                    console.log("✅ Fetched", paymentsData.length, "payment(s)");
                    
                    // Find payment for this contract
                    const contractPayment = Array.isArray(paymentsData)
                      ? paymentsData.find(p => !p.renewal && p.status === "success" && p.contract === parseInt(activeContractId))
                      : null;
                    
                    if (contractPayment) {
                      console.log("✅ Found payment:", contractPayment.reference);
                      setPayment(contractPayment);
                    } else {
                      console.warn("⚠️ No payment found for contract:", activeContractId);
                    }
                  } else {
                    console.error("❌ Failed to fetch payments, status:", paymentsRes.status);
                  }
                } catch (paymentErr) {
                  console.error("❌ Failed to fetch payment:", paymentErr);
                }
              }
            } else {
              const errorText = await contractRes.text();
              console.error("❌ Contract fetch failed:", contractRes.status, errorText?.slice(0, 300));
            }
          } else {
            console.log("⚠️ No contract ID available");
          }
        } else {
          console.warn("⚠️ Application not found:", applicationId);
        }
      } else {
        const errorText = await appRes.text();
        console.error("❌ Applications fetch failed:", appRes.status, errorText?.slice(0, 300));
      }
    } catch (e) {
      console.error("❌ Failed to fetch payment details:", e);
      Alert.alert("Error", "Failed to load payment details");
    } finally {
      setLoading(false);
    }
  };

  const formatDateShort = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    const dd = String(date.getDate()).padStart(2, "0");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const mmm = months[date.getMonth()];
    const yyyy = date.getFullYear();
    return `${dd}-${mmm}-${yyyy}`;
  };

  const handlePayment = async () => {
    if (alreadyPaid) {
      Alert.alert("Info", "Payment is already recorded for this contract.");
      return;
    }

    if (isDeadlinePassed) {
      Alert.alert("Error", "Payment deadline has passed. Please contact support.");
      return;
    }

    // Validate payment method selection
    if (!paymentMethod) {
      Alert.alert("Error", "Please select a payment method.");
      return;
    }

    // Validate phone number for mobile money
    const isMobileMoneyMethod = ["mtn_momo", "airtel_money", "zamtel_kwacha"].includes(paymentMethod);
    if (isMobileMoneyMethod && !phoneNumber.trim()) {
      Alert.alert("Error", "Phone number is required for mobile money payments.");
      return;
    }

    const activeContractId = contractId || contract?.id;
    
    if (!activeContractId) {
      Alert.alert("Error", "Contract ID is missing. Please try again.");
      console.error("No contract ID available:", { contractId, contractFromState: contract?.id });
      return;
    }

    console.log("Processing payment for contract:", activeContractId);
    console.log("Payment details:", { method: paymentMethod, phone: phoneNumber || "N/A" });

    setProcessingPayment(true);
    try {
      // Call the new payment initiation endpoint
      const response = await initiatePayment(activeContractId, {
        payment_method: paymentMethod,
        ...(isMobileMoneyMethod ? { phone_number: phoneNumber.trim() } : {}),
      });

      console.log("Payment initiation response:", response.data);

      if (response.status === 201 || response.status === 200) {
        const { payment, payment_url, detail } = response.data;
        
        console.log("Payment initiated successfully:", {
          reference: payment?.reference,
          status: payment?.status,
          paymentUrl: payment_url,
        });

        // If there's a payment URL, redirect to it (for test mode: simulate endpoint, for production: gateway)
        if (payment_url) {
          setPendingReference(payment?.reference || null);
          // Open the payment URL in WebView or browser
          // For test mode, this will show a form to simulate payment success
          Alert.alert(
            "Complete Payment",
            `Your payment has been initiated. Reference: ${payment?.reference}\n\nYou will be redirected to complete your payment.`,
            [
              {
                text: "Proceed to Payment",
                onPress: async () => {
                  try {
                    // Redirect to payment URL in a WebView or web browser
                    const { Linking } = require('react-native');
                    await Linking.openURL(payment_url);
                  } catch (err) {
                    console.error("Failed to open payment URL:", err);
                    setPendingReference(null);
                    Alert.alert("Error", "Failed to open payment page. Please try again.");
                  }
                },
              },
              {
                text: "Cancel",
                onPress: () => {
                  setPendingReference(null);
                  console.log("User cancelled payment");
                },
                style: "cancel"
              }
            ]
          );
        } else {
          // No payment URL means test mode success (direct payment)
          Alert.alert(
            "Payment Initiated",
            `Reference: ${payment?.reference}\nStatus: ${payment?.status}`,
            [
              {
                text: "OK",
                onPress: () => handlePaymentVerified(payment),
              },
            ]
          );
        }
      } else {
        Alert.alert("Error", "Failed to initiate payment.");
      }
    } catch (error) {
      console.error("Failed to initiate payment:", error);
      
      let errorMessage = "Payment initiation failed";
      if (error.response?.data?.detail) {
        errorMessage = error.response.data.detail;
      } else if (error.response?.data?.phone_number) {
        errorMessage = error.response.data.phone_number[0] || "Invalid phone number";
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      Alert.alert("Error", errorMessage);
    } finally {
      setProcessingPayment(false);
    }
  };

  const handlePaymentVerified = (paymentData) => {
    const status = String(paymentData?.status || "").toLowerCase();
    if (status === "success" || paymentData?.payment_made) {
      Alert.alert(
        "Payment Successful",
        "Your payment has been processed successfully! Your accommodation is now confirmed.",
        [
          {
            text: "View Applications",
            onPress: () => router.replace("/(tenant)/Applications"),
          },
        ]
      );
    } else if (status === "failed") {
      Alert.alert(
        "Payment Failed",
        "Your payment was not completed. Please try again.",
        [{ text: "OK" }]
      );
    } else {
      Alert.alert(
        "Payment Status",
        `Your payment is currently: ${paymentData?.status || "processing"}`
      );
    }
  };

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      const verifyPendingPayment = async () => {
        if (!pendingReference) return;
        try {
          const verifyResponse = await verifyPayment(pendingReference);
          if (!isActive) return;

          const data = verifyResponse?.data;
          const status = String(data?.status || "").toLowerCase();
          if (status === "success" || status === "failed" || data?.payment_made) {
            setPendingReference(null);
            handlePaymentVerified(data);
          }
        } catch (err) {
          console.error("Payment verification failed:", err);
        }
      };

      verifyPendingPayment();

      return () => {
        isActive = false;
      };
    }, [pendingReference, handlePaymentVerified])
  );

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[{ marginTop: 12, color: colors.textMuted }]}>Loading payment details...</Text>
        </View>
      </View>
    );
  }

  // Show error if application wasn't found
  if (!loading && !application) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Payment</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.centerContent}>
          <Ionicons name="alert-circle-outline" size={60} color={colors.primary} />
          <Text style={[{ marginTop: 16, fontSize: 16, fontWeight: '600', color: colors.textDark }]}>Application Not Found</Text>
          <Text style={[{ marginTop: 8, textAlign: 'center', paddingHorizontal: 40, color: colors.textMuted }]}>
            Unable to load payment details for this application.
          </Text>
          <TouchableOpacity 
            style={[styles.payButton, { backgroundColor: colors.primary, marginTop: 20, width: 200 }]}
            onPress={fetchPaymentDetails}
          >
            <Ionicons name="refresh-outline" size={18} color="#fff" />
            <Text style={styles.payButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
        <BottomNav />
      </View>
    );
  }

  // Extract data with correct field paths from backend serializer
  const monthlyRent = Number(
    contract?.application?.block?.bedspace_price ??   // ContractSerializer -> ApplicationNestedSerializer -> HostelBlockNestedSerializer
    application?.bedspace_price ??                    // ApplicationDetailSerializer
    0
  );
  
  const hostelName = 
    payment?.hostel_name ??                           // Payment record has hostel_name directly
    contract?.application?.block?.name ?? 
    application?.hostel_name ?? 
    application?.block ?? 
    "Not Available";
  
  // Handle tenant name extraction
  let tenantName = "Not Available";
  if (payment?.payer_name) {
    tenantName = payment.payer_name;
  } else if (contract?.application?.applicant) {
    const applicant = contract.application.applicant;
    const firstName = applicant.first_name || '';
    const lastName = applicant.last_name || '';
    tenantName = `${firstName} ${lastName}`.trim() || "Not Available";
  } else if (contract?.applicant_name) {
    tenantName = contract.applicant_name;
  } else if (application?.applicant?.name) {
    tenantName = application.applicant.name;
  }
    
  const months = Number(contract?.stay_duration_months ?? 1);
  const totalAmount = Number(contract?.checkout_amount ?? payment?.amount ?? monthlyRent * months).toFixed(2);
  const paymentDeadline = contract?.payment_deadline ? new Date(contract.payment_deadline) : null;
  const isDeadlinePassed = paymentDeadline ? new Date() > paymentDeadline : false;
  const alreadyPaid = !!contract?.payment_made;

  // Simplified logging
  console.log("💳 Payment Screen Data:", {
    hostelName,
    tenantName,
    monthlyRent,
    totalAmount,
    alreadyPaid,
    hasPayment: !!payment,
    hasContract: !!contract,
    hasApplication: !!application
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color={colors.textDark} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.textDark }]}>Payment</Text>
          <View style={{ width: 24 }} />
        </View>

        {/* Success Banner */}
        <View style={[styles.successBanner, { backgroundColor: colors.inputBackground }]}>
          <Ionicons name="checkmark-circle" size={32} color="#10b981" />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.bannerTitle, { color: colors.textDark }]}>Payment {alreadyPaid ? "Confirmed" : "Required"}!</Text>
            <Text style={[styles.bannerText, { color: colors.textMuted }]}>
              {alreadyPaid
                ? payment?.status === "success" 
                  ? `Your payment has been received. Reference: ${payment.reference || "N/A"}`
                  : "Your payment has been received. Your stay is now confirmed."
                : "Now complete your payment to finalize your booking"}
            </Text>
          </View>
        </View>

        {/* Payment Summary */}
        <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Payment Summary</Text>

          {/* Payment Status */}
          {alreadyPaid && (
            <>
              <View style={[styles.infoRow, { marginBottom: 8 }]}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Status</Text>
                <Text style={[styles.value, { color: colors.primary, fontWeight: '700' }]}>Paid</Text>
              </View>
              
              {payment && (
                <>
                  <View style={[styles.infoRow, { marginBottom: 8 }]}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>Payment Reference</Text>
                    <Text style={[styles.value, { color: colors.textDark, fontSize: 11 }]}>{payment.reference || "N/A"}</Text>
                  </View>
                  
                  <View style={[styles.infoRow, { marginBottom: 8 }]}>
                    <Text style={[styles.label, { color: colors.textMuted }]}>Payment Method</Text>
                    <Text style={[styles.value, { color: colors.textDark, textTransform: 'capitalize' }]}>
                      {payment.payment_method?.replace(/_/g, ' ') || "N/A"}
                    </Text>
                  </View>
                  
                  {payment.paid_at && (
                    <View style={[styles.infoRow, { marginBottom: 8 }]}>
                      <Text style={[styles.label, { color: colors.textMuted }]}>Paid On</Text>
                      <Text style={[styles.value, { color: colors.textDark }]}>{formatDateShort(payment.paid_at)}</Text>
                    </View>
                  )}
                </>
              )}
            </>
          )}

          {!alreadyPaid && paymentDeadline && (
            <View style={[styles.infoRow, { marginBottom: 8 }]}>
              <Text style={[styles.label, { color: colors.textMuted }]}>Payment Deadline</Text>
              <Text style={[styles.value, { color: isDeadlinePassed ? "#ef4444" : colors.textDark }]}>
                {formatDateShort(paymentDeadline)}
                {isDeadlinePassed ? " (Passed)" : ""}
              </Text>
            </View>
          )}

          {/* Hostel Info */}
          <View style={styles.infoRow}>
            <Text style={[styles.label, { color: colors.textMuted }]}>Hostel</Text>
            <Text style={[styles.value, { color: colors.textDark }]}>{hostelName}</Text>
          </View>
          
          {/* Tenant/Payer Info */}
          {(payment?.payer_name || tenantName !== "Not Available") && (
            <View style={styles.infoRow}>
              <Text style={[styles.label, { color: colors.textMuted }]}>Tenant</Text>
              <Text style={[styles.value, { color: colors.textDark }]}>{tenantName}</Text>
            </View>
          )}

          {/* Stay Summary */}
          {contract && (
            <View style={[styles.summarySection, { backgroundColor: colors.inputBackground }]}>
              <Text style={[styles.summaryTitle, { color: colors.textDark }]}>Stay Summary</Text>
              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Check-in Date</Text>
                <Text style={[styles.value, { color: colors.textDark }]}> {formatDateShort(contract.start_date)}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Check-out Date</Text>
                <Text style={[styles.value, { color: colors.textDark }]}> {formatDateShort(contract.end_date)}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Stay Duration</Text>
                <Text style={[styles.value, { color: colors.textDark }]}> {contract.stay_duration_months} month{contract.stay_duration_months > 1 ? "s" : ""}</Text>
              </View>
            </View>
          )}

          {/* Pricing Breakdown */}
          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {payment ? (
            // Show actual payment details if payment exists
            <>
              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Amount Paid</Text>
                <Text style={[styles.value, { color: colors.textDark }]}>K {Number(payment.amount).toFixed(2)}</Text>
              </View>
              
              {payment.payment_period_start && payment.payment_period_end && (
                <View style={styles.infoRow}>
                  <Text style={[styles.label, { color: colors.textMuted }]}>Payment Period</Text>
                  <Text style={[styles.value, { color: colors.textDark, fontSize: 11 }]}>
                    {formatDateShort(payment.payment_period_start)} - {formatDateShort(payment.payment_period_end)}
                  </Text>
                </View>
              )}
            </>
          ) : (
            // Show calculation if no payment yet
            <>
              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Monthly Rent</Text>
                <Text style={[styles.value, { color: colors.textDark }]}>K {monthlyRent}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Duration</Text>
                <Text style={[styles.value, { color: colors.textDark }]}>{months} month(s)</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={[styles.label, { color: colors.textMuted }]}>Total for Stay</Text>
                <Text style={[styles.value, { color: colors.textDark }]}>{`K ${totalAmount}`}</Text>
              </View>
            </>
          )}

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Total */}
          <View style={[styles.totalRow, { backgroundColor: colors.inputBackground }]}>
            <Text style={[styles.totalLabel, { color: colors.textDark }]}>
              {alreadyPaid ? "Total Amount Paid" : "Total Amount Due"}
            </Text>
            <Text style={[styles.totalAmount, { color: colors.primary }]}>
              K {alreadyPaid && payment ? Number(payment.amount).toFixed(2) : totalAmount}
            </Text>
          </View>
        </View>

        {/* Payment Methods */}
        {!alreadyPaid && !isDeadlinePassed && (
          <>
            <View style={[styles.methodsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Select Payment Method</Text>

              <TouchableOpacity
                style={[
                  styles.methodButton,
                  { borderColor: paymentMethod === "bank_transfer" ? colors.primary : colors.border },
                  paymentMethod === "bank_transfer" && { backgroundColor: colors.primary + "10" },
                ]}
                onPress={() => setPaymentMethod("bank_transfer")}
              >
                <View style={[styles.methodIcon, { backgroundColor: colors.inputBackground }]}>
                  <Ionicons name="card-outline" size={24} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodName, { color: colors.textDark }]}>Bank Transfer</Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]}>Direct bank deposit</Text>
                </View>
                {paymentMethod === "bank_transfer" && (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.methodButton,
                  { borderColor: paymentMethod === "mtn_momo" ? colors.primary : colors.border },
                  paymentMethod === "mtn_momo" && { backgroundColor: colors.primary + "10" },
                ]}
                onPress={() => setPaymentMethod("mtn_momo")}
              >
                <View style={[styles.methodIcon, { backgroundColor: colors.inputBackground }]}>
                  <Ionicons name="phone-portrait-outline" size={24} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodName, { color: colors.textDark }]}>MTN Mobile Money</Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]}>Fast and secure</Text>
                </View>
                {paymentMethod === "mtn_momo" && (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.methodButton,
                  { borderColor: paymentMethod === "airtel_money" ? colors.primary : colors.border },
                  paymentMethod === "airtel_money" && { backgroundColor: colors.primary + "10" },
                ]}
                onPress={() => setPaymentMethod("airtel_money")}
              >
                <View style={[styles.methodIcon, { backgroundColor: colors.inputBackground }]}>
                  <Ionicons name="phone-portrait-outline" size={24} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodName, { color: colors.textDark }]}>Airtel Money</Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]}>Quick payment option</Text>
                </View>
                {paymentMethod === "airtel_money" && (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.methodButton,
                  { borderColor: paymentMethod === "zamtel_kwacha" ? colors.primary : colors.border },
                  paymentMethod === "zamtel_kwacha" && { backgroundColor: colors.primary + "10" },
                ]}
                onPress={() => setPaymentMethod("zamtel_kwacha")}
              >
                <View style={[styles.methodIcon, { backgroundColor: colors.inputBackground }]}>
                  <Ionicons name="phone-portrait-outline" size={24} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodName, { color: colors.textDark }]}>Zamtel Kwacha</Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]}>Via Zamtel network</Text>
                </View>
                {paymentMethod === "zamtel_kwacha" && (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.methodButton,
                  { borderColor: paymentMethod === "card" ? colors.primary : colors.border },
                  paymentMethod === "card" && { backgroundColor: colors.primary + "10" },
                ]}
                onPress={() => setPaymentMethod("card")}
              >
                <View style={[styles.methodIcon, { backgroundColor: colors.inputBackground }]}>
                  <Ionicons name="card-outline" size={24} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodName, { color: colors.textDark }]}>Credit/Debit Card</Text>
                  <Text style={[styles.methodDesc, { color: colors.textMuted }]}>Visa, Mastercard, etc.</Text>
                </View>
                {paymentMethod === "card" && (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                )}
              </TouchableOpacity>
            </View>

            {/* Phone Number Input for Mobile Money */}
            {["mtn_momo", "airtel_money", "zamtel_kwacha"].includes(paymentMethod) && (
              <View style={[styles.methodsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.sectionTitle, { color: colors.textDark }]}>Mobile Money Details</Text>
                <TextInput
                  style={[
                    styles.phoneInput,
                    {
                      backgroundColor: colors.inputBackground,
                      color: colors.textDark,
                      borderColor: colors.border,
                    },
                  ]}
                  placeholder="Enter phone number (e.g., 0777123456)"
                  placeholderTextColor={colors.textMuted}
                  value={phoneNumber}
                  onChangeText={setPhoneNumber}
                  keyboardType="phone-pad"
                  editable={!processingPayment}
                />
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  Enter the phone number associated with your {paymentMethod === "mtn_momo" ? "MTN" : paymentMethod === "airtel_money" ? "Airtel" : "Zamtel"} account
                </Text>
              </View>
            )}
          </>
        )}

        {/* Info Note */}
        {!alreadyPaid && (
          <View style={[styles.infoNote, { backgroundColor: colors.inputBackground }]}>
            <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
            <Text style={[styles.infoNoteText, { color: colors.textDark }]}>
              A confirmation email will be sent once your payment is processed successfully.
            </Text>
          </View>
        )}

        {/* Pay Button */}
        {!alreadyPaid && (
          <View style={[styles.footer, { backgroundColor: colors.background }]}>
            <TouchableOpacity
              style={[styles.payButton, { backgroundColor: colors.primary }]}
              onPress={handlePayment}
              disabled={processingPayment || alreadyPaid || isDeadlinePassed}
            >
              {processingPayment ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Ionicons name="wallet-outline" size={18} color="#fff" />
                  <Text style={styles.payButtonText}>
                    {alreadyPaid ? "Payment Recorded" : isDeadlinePassed ? "Deadline Passed" : `Pay K ${totalAmount}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "600",
  },
  successBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginVertical: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 4,
  },
  bannerText: {
    fontSize: 12,
  },
  summaryCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  summarySection: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
  },
  value: {
    fontSize: 13,
    fontWeight: "500",
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: "700",
  },
  methodsCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  methodButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 12,
    borderRadius: 10,
    borderWidth: 1,
    gap: 12,
  },
  methodIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  methodName: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 2,
  },
  methodDesc: {
    fontSize: 12,
  },
  infoNote: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  infoNoteText: {
    fontSize: 12,
    flex: 1,
    lineHeight: 16,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 80,
  },
  payButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  payButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  phoneInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
    marginBottom: 8,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 16,
  },
});