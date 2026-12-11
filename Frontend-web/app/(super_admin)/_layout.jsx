import React from "react";
import SharedRoleRoute from "../../components/SharedRoleRoute";

export default function LandlordLayout() {
  return <SharedRoleRoute group="(super_admin)" />;
}
