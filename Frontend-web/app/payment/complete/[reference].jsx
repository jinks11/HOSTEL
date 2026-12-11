import React from "react";
import { Redirect, useLocalSearchParams } from "expo-router";

export default function PaymentReturn() {
  const { reference } = useLocalSearchParams();
  return <Redirect href={{ pathname: "/(tenant)/Payment", params: { reference } }} />;
}
