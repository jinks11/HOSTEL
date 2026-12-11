import React from "react";
import { ActivityIndicator } from "react-native";
import { Redirect, Slot } from "expo-router";
import { useAuth } from "../../contexts/AuthContext";

export default function CaretakerLayout() {
  const { user, loadingAuth } = useAuth();
  if (loadingAuth) return <ActivityIndicator accessibilityLabel="Checking sign-in" />;
  return user ? <Slot /> : <Redirect href="/Login" />;
}
