import React from "react";
import { ActivityIndicator } from "react-native";
import { Redirect, Slot, useLocalSearchParams, useSegments } from "expo-router";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";

const SHARED_ROUTES = new Set(["Home", "Applications", "Notifications", "Profile"]);

export default function SharedRoleRoute({ group }) {
  const { user, loadingAuth } = useAuth();
  const { colors } = useTheme();
  const [activeGroup, screen] = useSegments();
  const params = useLocalSearchParams();

  const landlordRoute = group === "(super_admin)";
  if (activeGroup === group && (landlordRoute || SHARED_ROUTES.has(screen) || screen === "EditProfile")) {
    if (loadingAuth) return <ActivityIndicator color={colors.primary} />;
    if (!user) {
      if (landlordRoute && screen === "AddHostel") {
        return <Redirect href={{ pathname: "/Login", params: { hostelForm: "add" } }} />;
      }
      if (landlordRoute && screen === "EditHostel" && typeof params.id === "string" && /^\d+$/.test(params.id)) {
        return <Redirect href={{ pathname: "/Login", params: { hostelForm: "edit", hostelId: params.id } }} />;
      }
      return <Redirect href="/Login" />;
    }
    const destination = { student: "(tenant)", SuperAdmin: "(super_admin)" }[user?.role];
    if (destination && destination !== group) {
      if (screen === "EditProfile" || !SHARED_ROUTES.has(screen)) {
        return <Redirect href={`/${destination}/Profile`} />;
      }
      return <Redirect href={{ pathname: `/${destination}/${screen}`, params }} />;
    }
  }
  return <Slot />;
}
