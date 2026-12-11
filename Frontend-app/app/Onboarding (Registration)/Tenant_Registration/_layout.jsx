import React from "react";
import { Slot } from "expo-router";
import { RegistrationDraftProvider } from "../../../contexts/RegistrationDraftContext";

export default function RegistrationLayout() {
  return (
    <RegistrationDraftProvider>
      <Slot />
    </RegistrationDraftProvider>
  );
}
