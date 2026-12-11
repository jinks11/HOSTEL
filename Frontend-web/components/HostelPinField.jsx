import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import { readHostelPin } from "../lib/hostelCoordinates";
import { FormButton, FormField, formStyles } from "./FormControls";
import HostelPinMap from "./HostelPinMap";

const TARGET_ACCURACY_METERS = 15;
const LOCATION_WAIT_MS = 25000;

export default function HostelPinField({ latitude, longitude, onChange }) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");
  const stopLocation = useRef(null);
  const { pin, error } = readHostelPin(latitude, longitude);

  useEffect(() => () => stopLocation.current?.(), []);

  const updatePin = (coordinates) => {
    stopLocation.current?.();
    setLocating(false);
    setNotice("");
    onChange(coordinates);
  };

  const toggleMap = () => {
    if (expanded) {
      stopLocation.current?.();
      setLocating(false);
      setNotice("");
    }
    setExpanded(!expanded);
  };

  const locate = () => {
    if (stopLocation.current) return;
    const geolocation = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
    if (!geolocation) {
      setNotice("Location is unavailable here. Open the form in a browser on localhost or HTTPS, or choose the entrance on the map.");
      return;
    }

    let watchId;
    let bestAccuracy = Infinity;
    let active = true;
    const timer = setTimeout(() => {
      const best = Number.isFinite(bestAccuracy) ? ` Best reading: about ${Math.ceil(bestAccuracy)} m.` : "";
      finish(`No reading within ${TARGET_ACCURACY_METERS} m.${best} Try a phone at the hostel entrance or set the pin manually.`);
    }, LOCATION_WAIT_MS);

    stopLocation.current = () => {
      active = false;
      clearTimeout(timer);
      if (watchId !== undefined) geolocation.clearWatch(watchId);
      stopLocation.current = null;
    };

    const finish = (message) => {
      stopLocation.current?.();
      setLocating(false);
      setNotice(message);
    };

    setLocating(true);
    setNotice("Stand at the hostel entrance while your device gets a location reading.");
    watchId = geolocation.watchPosition(
      ({ coords }) => {
        if (!active || !Number.isFinite(coords.accuracy) || coords.accuracy <= 0) return;
        if (coords.accuracy >= bestAccuracy) return;
        bestAccuracy = coords.accuracy;
        const accuracy = Math.ceil(bestAccuracy);
        if (bestAccuracy > TARGET_ACCURACY_METERS) {
          setNotice(`Best reading so far: about ${accuracy} m. Waiting for a more precise location.`);
          return;
        }

        updatePin({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) });
        setNotice(`Device reports about ${accuracy} m accuracy. Check that the pin marks the hostel entrance before saving.`);
      },
      ({ code }) => {
        if (!active || code !== 1) return;
        finish("Location permission was denied. Allow it in your browser and device settings, or set the pin manually.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: LOCATION_WAIT_MS },
    );
  };

  return (
    <View style={styles.section}>
      <Text style={[formStyles.heading, { color: colors.textDark }]}>Map pin (optional)</Text>
      <Text style={[formStyles.body, { color: colors.textMuted }]}>
        {pin
          ? `Selected pin: ${pin.latitude}, ${pin.longitude}`
          : "Set the entrance tenants should use. With an empty pin, directions use the written address."}
      </Text>
      <View style={formStyles.row}>
        <FormButton
          secondary
          label={expanded ? "Hide map pin" : pin ? "Edit map pin" : "Set map pin"}
          onPress={toggleMap}
        />
        {!!(latitude || longitude) && (
          <FormButton secondary label="Clear map pin" onPress={() => updatePin({ latitude: "", longitude: "" })} />
        )}
      </View>
      {expanded && (
        <>
          {Platform.OS === "web" && (
            <>
              <FormButton secondary disabled={locating} label={locating ? "Getting location…" : "Use my location"} onPress={locate} />
              {notice ? <Text accessibilityLiveRegion="polite" style={[formStyles.body, { color: colors.textMuted }]}>{notice}</Text> : null}
              <HostelPinMap pin={pin} onPick={updatePin} />
              <Text style={[formStyles.body, { color: colors.textMuted }]}>Choose a point on the map or enter the coordinates below.</Text>
            </>
          )}
          <View style={formStyles.row}>
            <View style={styles.coordinate}>
              <FormField label="Latitude" value={latitude} onChangeText={(next) => updatePin({ latitude: next, longitude })} />
            </View>
            <View style={styles.coordinate}>
              <FormField label="Longitude" value={longitude} onChangeText={(next) => updatePin({ latitude, longitude: next })} />
            </View>
          </View>
          {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, marginBottom: 20 },
  coordinate: { flexGrow: 1, minWidth: 128 },
});
