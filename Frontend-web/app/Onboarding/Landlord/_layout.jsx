import React from "react";
import { Slot } from "expo-router";
import { LandlordDraftProvider } from "../../../contexts/LandlordDraftContext";

export default function LandlordOnboardingLayout() {
  return (
    <LandlordDraftProvider>
      <Slot />
    </LandlordDraftProvider>
  );
}
