import Constants from "expo-constants";
import { Platform } from "react-native";
import * as Device from "expo-device";
import { registerPushDevice } from "./api";

export async function enableDevicePush() {
  const projectId = Constants.easConfig?.projectId || process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (Platform.OS !== "android" || !Device.isDevice || !projectId || Constants.executionEnvironment === "storeClient") {
    throw new Error("Device alerts require an Android development build configured for push on a physical device.");
  }
  const Notifications = await import("expo-notifications");
  await Notifications.setNotificationChannelAsync("hostel-updates", {
    name: "Hostel updates", importance: Notifications.AndroidImportance.HIGH,
  });
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") throw new Error("Allow notifications in Android settings to receive device alerts.");
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await registerPushDevice(data);
}
