import React from "react";
import { Redirect } from "expo-router";
import { useAuth } from "../../contexts/AuthContext";

export default function CaretakerProfile() {
  const { user } = useAuth();
  return <Redirect href={user?.role === "SuperAdmin" ? "/(super_admin)/Profile" : "/(tenant)/Profile"} />;
}
