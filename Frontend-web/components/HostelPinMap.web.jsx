import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

const DEFAULT_CENTER = [-15.4167, 28.2833];
const TILE_URL = process.env.EXPO_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

function updateMarker(state, pin) {
  if (!state) return;
  const { map, marker } = state;
  if (!pin) {
    marker.remove();
    return;
  }

  const position = [Number(pin.latitude), Number(pin.longitude)];
  marker.setLatLng(position).addTo(map);
  if (!map.getBounds().pad(-0.1).contains(position)) map.panTo(position);
}

export default function HostelPinMap({ pin, onPick }) {
  const container = useRef(null);
  const state = useRef(null);
  const selection = useRef({ pin, onPick });
  const [mapError, setMapError] = React.useState(false);

  useEffect(() => {
    selection.current = { pin, onPick };
    updateMarker(state.current, pin);
  }, [pin, onPick]);

  useEffect(() => {
    let active = true;
    let map;
    import("leaflet").then(({ default: L }) => {
      if (!active || !container.current) return;
      map = L.map(container.current, { scrollWheelZoom: false });
      const start = selection.current.pin;
      map.setView(start ? [Number(start.latitude), Number(start.longitude)] : DEFAULT_CENTER, start ? 16 : 12);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);

      const marker = L.circleMarker(DEFAULT_CENTER, {
        radius: 8, color: "#fff", weight: 2, fillColor: "#1769c2", fillOpacity: 1, interactive: false,
      });
      state.current = { map, marker };
      updateMarker(state.current, start);

      map.on("click", ({ latlng }) => {
        const point = latlng.wrap();
        selection.current.onPick({
          latitude: point.lat.toFixed(6),
          longitude: point.lng.toFixed(6),
        });
      });
    }).catch(() => { if (active) setMapError(true); });

    return () => {
      active = false;
      map?.remove();
      state.current = null;
    };
  }, []);

  if (mapError) return <p role="alert">Map preview unavailable. You can still enter coordinates below.</p>;
  return (
    <div
      ref={container}
      role="region"
      aria-label="Choose the hostel entrance on the map"
      style={{ height: 270, borderRadius: 8, backgroundColor: "#e8eef5", overflow: "hidden", isolation: "isolate" }}
    />
  );
}
