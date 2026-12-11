import React from "react";
import SharedRoleRoute from "../../components/SharedRoleRoute";

export default function TenantLayout() {
  return <SharedRoleRoute group="(tenant)" />;
}
