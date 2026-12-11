/*
Overview:
- Landlord onboarding step 2.
- Rendered under global providers from `_layout.jsx` (Auth, Theme, Safe Area).
- Continues data collection and verification; routed via Expo Router.
*/

// app//Onboarding (Registration)/Landlord_Registration/LandlordOnboarding2.jsx
import React, { useMemo, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from "react-native";
import { useRouter } from "expo-router";
import { useRegistrationDraft } from "../../../contexts/RegistrationDraftContext";
import HeaderBack from "../../../components/HeaderBack";
import ProgressBar from "../../../components/ProgressBar";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../../../contexts/ThemeContext";

export default function LandlordOnboarding2() {
  const router = useRouter();
  const { params, updateDraft } = useRegistrationDraft();
  const { colors } = useTheme();

  // State for payment type (bank or mobile-money)
  const [paymentType, setPaymentType] = useState(params.paymentType || "bank");
  
  // State for bank account details
  const [bankName, setBankName] = useState(params.bankName || "");
  const [accountHolderName, setAccountHolderName] = useState(params.accountHolderName || "");
  const [bankAccountNumber, setBankAccountNumber] = useState(params.bankAccountNumber || "");
  
  // State for mobile money details
  const [mobileNetwork, setMobileNetwork] = useState(params.mobileNetwork || "");
  const [mobileMoneyNumber, setMobileMoneyNumber] = useState(params.mobileMoneyNumber || "");
  const [mobileAccountName, setMobileAccountName] = useState(params.mobileAccountName || "");
  
  // State for errors
  const [bankNameError, setBankNameError] = useState("");
  const [accountHolderNameError, setAccountHolderNameError] = useState("");
  const [bankAccountNumberError, setBankAccountNumberError] = useState("");
  const [mobileNetworkError, setMobileNetworkError] = useState("");
  const [mobileMoneyNumberError, setMobileMoneyNumberError] = useState("");
  
  // State for dropdowns
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const [showNetworkDropdown, setShowNetworkDropdown] = useState(false);
  
  // Bank options for a clean dropdown list
  const bankOptions = [
    "Absa Bank",
    "Access Bank",
    "Bank of Zambia",
    "Ecobank",
    "FNB Zambia",
    "Stanbic Bank",
    "Standard Chartered",
    "ZANACO",
    "First Capital Bank",
    "NATSAVE",
  ];

  // Mobile network options: display name -> backend value
  const mobileNetworkOptions = {
    "MTN": "mtn",
    "Airtel": "airtel",
    "Zamtel": "zamtel"
  };
  const mobileNetworkDisplayNames = Object.keys(mobileNetworkOptions);

  const styles = useMemo(() => createStyles(colors), [colors]);

  const isBank = paymentType === "bank";
  const isMobileMoney = paymentType === "mobile-money";

  // Format bank account number with spaces for readability
  const formatBankAccountNumber = (text) => {
    // Remove all non-digits
    const digits = text.replace(/\D/g, "");
    
    // Group digits: pattern "3" for 3-3-6 structure (like in web version)
    let formatted = "";
    for (let i = 0; i < digits.length; i++) {
      if (i > 0 && i % 3 === 0 && i < 6) {
        formatted += " ";
      } else if (i > 0 && i % 3 === 0 && i >= 6) {
        formatted += " ";
      }
      formatted += digits[i];
    }
    
    return formatted;
  };

  const handleBankAccountNumberChange = (text) => {
    const formatted = formatBankAccountNumber(text);
    setBankAccountNumber(formatted);
    
    // Basic validation
    const digits = formatted.replace(/\s/g, "");
    setBankAccountNumberError(
      isBank && digits.length < 6 ? "Account number is too short" : ""
    );
  };

  const handleMobileMoneyNumberChange = (text) => {
    // Allow digits only and limit to 9
    const digits = text.replace(/\D/g, "").slice(0, 9);
    setMobileMoneyNumber(digits);
    
    setMobileMoneyNumberError(
      isMobileMoney && digits.length !== 9 ? "Mobile money number must be 9 digits" : ""
    );
  };

  const handleBankNameSelect = (selectedBank) => {
    setBankName(selectedBank);
    setBankNameError(isBank && selectedBank.trim() === "" ? "Bank name is required" : "");
    setShowBankDropdown(false);
  };

  const handleAccountHolderNameChange = (text) => {
    setAccountHolderName(text);
    setAccountHolderNameError(
      isBank && text.trim() === "" ? "Account holder name is required" : ""
    );
  };

  const isFormValid = () => {
    if (paymentType === "bank") {
      const bankNameValid = bankName && bankName.trim() !== "";
      const accountHolderValid = accountHolderName && accountHolderName.trim() !== "";
      const accountNumberValid = bankAccountNumber && bankAccountNumber.replace(/\s/g, "").length >= 6;
      
      return bankNameValid && accountHolderValid && accountNumberValid;
    } else if (paymentType === "mobile-money") {
      const networkValid = mobileNetwork && mobileNetwork.trim() !== "";
      const numberValid = mobileMoneyNumber && mobileMoneyNumber.length === 9;
      
      return networkValid && numberValid;
    }
    
    return false;
  };

  const renderBankAccountContent = () => (
    <>
      <Text style={styles.fieldLabel}>Bank Name</Text>
      <TouchableOpacity
        style={[styles.input, styles.inputWithIcon, bankNameError && { borderColor: "#ef4444" }]}
        onPress={() => setShowBankDropdown((prev) => !prev)}
        activeOpacity={0.8}
      >
        <Text style={{ color: bankName ? colors.textDark : colors.textMuted }}>
          {bankName || "Select bank"}
        </Text>
        <MaterialIcons name="arrow-drop-down" size={26} color={colors.textMuted} />
      </TouchableOpacity>

      {showBankDropdown && (
        <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {bankOptions.map((option) => (
            <TouchableOpacity
              key={option}
              onPress={() => handleBankNameSelect(option)}
            >
              <Text style={[styles.dropdownItem, { color: colors.textDark }]}>{option}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {bankNameError ? <Text style={styles.errorText}>{bankNameError}</Text> : null}

      <Text style={styles.fieldLabel}>Account Holder Name</Text>
      <TextInput
        style={[styles.input, accountHolderNameError && { borderColor: "#ef4444" }]}
        placeholder="Account Holder Name"
        placeholderTextColor={colors.placeholder}
        value={accountHolderName}
        onChangeText={handleAccountHolderNameChange}
      />
      {accountHolderNameError ? <Text style={styles.errorText}>{accountHolderNameError}</Text> : null}

      <Text style={styles.fieldLabel}>Account Number</Text>
      <TextInput
        style={[styles.input, bankAccountNumberError && { borderColor: "#ef4444" }]}
        placeholder="e.g. 123 456 789 101 112 134"
        placeholderTextColor={colors.placeholder}
        value={bankAccountNumber}
        onChangeText={handleBankAccountNumberChange}
        keyboardType="numeric"
      />
      {bankAccountNumberError ? <Text style={styles.errorText}>{bankAccountNumberError}</Text> : null}
    </>
  );

  const renderMobileMoneyContent = () => (
    <>
      <Text style={styles.fieldLabel}>Mobile Network</Text>
      <TouchableOpacity
        style={[styles.input, styles.inputWithIcon, mobileNetworkError && { borderColor: "#ef4444" }]}
        onPress={() => setShowNetworkDropdown((prev) => !prev)}
        activeOpacity={0.8}
      >
        <Text style={{ color: mobileNetwork ? colors.textDark : colors.textMuted }}>
          {mobileNetwork || "Select network"}
        </Text>
        <MaterialIcons name="arrow-drop-down" size={26} color={colors.textMuted} />
      </TouchableOpacity>

      {showNetworkDropdown && (
        <View style={[styles.dropdown, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {mobileNetworkDisplayNames.map((displayName) => (
            <TouchableOpacity
              key={displayName}
              onPress={() => {
                setMobileNetwork(displayName);
                setMobileNetworkError("");
                setShowNetworkDropdown(false);
              }}
            >
              <Text style={[styles.dropdownItem, { color: colors.textDark }]}>{displayName}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {mobileNetworkError ? <Text style={styles.errorText}>{mobileNetworkError}</Text> : null}

      <Text style={styles.fieldLabel}>Mobile Money Number</Text>
      <View style={styles.phoneInputContainer}>
        <View style={[styles.countryCode, { backgroundColor: colors.card }]}>
          <Text style={[styles.countryCodeText, { color: colors.textDark }]}>+260</Text>
        </View>
        <TextInput
          style={[styles.input, styles.phoneInput, mobileMoneyNumberError && { borderColor: "#ef4444" }]}
          placeholder="e.g. 976123456"
          placeholderTextColor={colors.placeholder}
          value={mobileMoneyNumber}
          onChangeText={handleMobileMoneyNumberChange}
          keyboardType="phone-pad"
          maxLength={9}
        />
      </View>
      {mobileMoneyNumberError ? <Text style={styles.errorText}>{mobileMoneyNumberError}</Text> : null}

      <Text style={styles.fieldLabel}>Account Name </Text>
      <TextInput
        style={styles.input}
        placeholder="Account Name"
        placeholderTextColor={colors.placeholder}
        value={mobileAccountName}
        onChangeText={setMobileAccountName}
      />
    </>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <HeaderBack onPress={() => router.back()} />
        <View style={styles.container}>
          <ProgressBar step={2} total={4} />
          <Text style={styles.header}>Global Payment Details</Text>
          <Text style={styles.sub}>
            Define how you want to receive payments globally across all your hostels.
          </Text>

          {/* Payment Type Selection Tabs */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[
                styles.tab,
                paymentType === "bank" && styles.activeTab,
                { borderColor: colors.border }
              ]}
              onPress={() => {
                setPaymentType("bank");
                setShowBankDropdown(false);
                setShowNetworkDropdown(false);
                // Clear mobile money errors when switching to bank
                setMobileNetworkError("");
                setMobileMoneyNumberError("");
              }}
            >
              <Text style={[
                styles.tabText,
                { color: paymentType === "bank" ? colors.primary : colors.textDark }
              ]}>
                Bank Account
              </Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[
                styles.tab,
                paymentType === "mobile-money" && styles.activeTab,
                { borderColor: colors.border }
              ]}
              onPress={() => {
                setPaymentType("mobile-money");
                setShowBankDropdown(false);
                setShowNetworkDropdown(false);
                // Clear bank errors when switching to mobile money
                setBankNameError("");
                setAccountHolderNameError("");
                setBankAccountNumberError("");
              }}
            >
              <Text style={[
                styles.tabText,
                { color: paymentType === "mobile-money" ? colors.primary : colors.textDark }
              ]}>
                Mobile Money
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab Content */}
          <View style={styles.tabContent}>
            {paymentType === "bank" ? renderBankAccountContent() : renderMobileMoneyContent()}
          </View>

          {/* Next Button */}
          <TouchableOpacity
            style={[styles.next, { 
              backgroundColor: isFormValid() ? colors.primary : colors.border, 
              opacity: isFormValid() ? 1 : 0.6 
            }]}
            onPress={() => {
              if (!isFormValid()) return;
              
              // Convert display name to backend value for mobile network
              const backendMobileNetwork = mobileNetwork ? mobileNetworkOptions[mobileNetwork] : "";
              
              updateDraft({
                paymentType,
                bankName,
                accountHolderName,
                bankAccountNumber,
                mobileNetwork: backendMobileNetwork,
                mobileMoneyNumber,
                mobileAccountName,
              });
              
              // If coming from review, go back to review; otherwise continue to next step
              if (params.fromReview === "true") {
                router.replace({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding4" });
              } else {
                router.push({ pathname: "/Onboarding (Registration)/Landlord_Registration/LandlordOnboarding3" });
              }
            }}
            disabled={!isFormValid()}
          >
            <Text style={styles.nextText}>
              {params.fromReview === "true" ? "Save & Return to Review" : "Next"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    container: { padding: 20 },
    header: { 
      fontSize: 20, 
      fontWeight: "700", 
      color: colors.textDark, 
      marginTop: 6, 
      marginBottom: 6, 
      textAlign: "center" 
    },
    sub: { 
      color: colors.textMuted, 
      marginBottom: 12, 
      textAlign: "center" 
    },
    fieldLabel: { 
      fontSize: 14, 
      fontWeight: "600", 
      color: colors.textDark, 
      marginBottom: 4, 
      marginLeft: 2, 
      marginTop: 10 
    },
    input: { 
      borderWidth: 1, 
      borderColor: colors.border, 
      borderRadius: 6, 
      padding: 12, 
      fontSize: 14, 
      backgroundColor: colors.inputBackground, 
      color: colors.textDark, 
      marginBottom: 6 
    },
    inputWithIcon: { 
      flexDirection: "row", 
      alignItems: "center", 
      justifyContent: "space-between" 
    },
    errorText: { 
      color: "#ef4444", 
      fontSize: 12, 
      marginLeft: 4, 
      marginTop: -4, 
      marginBottom: 6 
    },
    next: { 
      paddingVertical: 14, 
      borderRadius: 8, 
      alignItems: "center", 
      marginTop: 18, 
      marginBottom: 30 
    },
    nextText: { 
      color: "#fff", 
      fontWeight: "700" 
    },
    
    // Tab Styles
    tabContainer: {
      flexDirection: "row",
      marginBottom: 20,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    tab: {
      flex: 1,
      paddingVertical: 12,
      alignItems: "center",
      borderBottomWidth: 2,
      borderBottomColor: "transparent",
    },
    activeTab: {
      borderBottomColor: colors.primary,
    },
    tabText: {
      fontSize: 14,
      fontWeight: "600",
    },
    tabContent: {
      marginTop: 10,
    },
    
    // Dropdown Styles
    dropdown: { 
      borderWidth: 1, 
      borderRadius: 6, 
      zIndex: 10, 
      elevation: 3, 
      marginTop: -6, 
      marginBottom: 12 
    },
    dropdownItem: { 
      padding: 15, 
      fontSize: 14 
    },
    
    // Phone Input Styles
    phoneInputContainer: {
      flexDirection: "row",
      alignItems: "center",
    },
    countryCode: {
      height: 48,
      paddingHorizontal: 12,
      justifyContent: "center",
      borderTopLeftRadius: 6,
      borderBottomLeftRadius: 6,
      borderWidth: 1,
      borderRightWidth: 0,
      borderColor: colors.border,
    },
    countryCodeText: {
      fontSize: 14,
      fontWeight: "600",
    },
    phoneInput: {
      flex: 1,
      borderTopLeftRadius: 0,
      borderBottomLeftRadius: 0,
      marginBottom: 0,
    },
  });
}