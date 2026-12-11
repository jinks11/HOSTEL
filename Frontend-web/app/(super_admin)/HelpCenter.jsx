import React from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FormButton, formStyles } from "../../components/FormControls";
import ResponsiveShell from "../../components/ResponsiveShell";
import { useTheme } from "../../contexts/ThemeContext";

const topics = [
  { title: "Set up rooms and caretaker access", text: "Open a property and select Rooms and beds. Create the room layout, then enter the email address of an existing caretaker account.", path: "/(super_admin)/Hostels", button: "Open hostels" },
  { title: "Review applications and offers", text: "Open an application to send an offer and set its deadline. An offer holds one bedspace until it expires, is declined, or becomes a confirmed booking.", path: "/(super_admin)/Applications", button: "Open applications" },
  { title: "Check a tenant payment", text: "Use Payments to see the payment status and reference for a booking.", path: "/(super_admin)/Payments", button: "Open payments" },
  { title: "Manage maintenance reports", text: "Start work on a pending report, add notes for the tenant, and mark it resolved when the work is complete.", path: "/(super_admin)/Maintenance", button: "Open maintenance" },
];

export default function HelpCenter() {
  const router = useRouter();
  const { colors } = useTheme();
  const support = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;
  const body = [formStyles.body, { color: colors.textMuted }];

  return (
    <ResponsiveShell userType="super_admin">
      <ScrollView contentContainerStyle={formStyles.page}>
        <Text accessibilityRole="header" style={[formStyles.title, { color: colors.textDark }]}>Help Center</Text>
        {topics.map((topic) => (
          <View key={topic.path} style={[formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[formStyles.heading, { color: colors.textDark }]}>{topic.title}</Text>
            <Text style={body}>{topic.text}</Text>
            <FormButton label={topic.button} secondary onPress={() => router.push(topic.path)} />
          </View>
        ))}
        {support && <FormButton label="Email support" secondary onPress={() => Linking.openURL(`mailto:${support}`)} />}
        <FormButton label="Back to profile" secondary onPress={() => router.replace("/(super_admin)/Profile")} />
      </ScrollView>
    </ResponsiveShell>
  );
}
