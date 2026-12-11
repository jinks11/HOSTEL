const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export function readHostelPin(latitude, longitude) {
  const lat = String(latitude ?? "").trim();
  const lng = String(longitude ?? "").trim();
  if (!lat && !lng) return { pin: null };
  if (!lat || !lng) return { error: "Provide both latitude and longitude, or clear the map pin." };

  const latNumber = Number(lat);
  const lngNumber = Number(lng);
  if (!DECIMAL.test(lat) || !DECIMAL.test(lng) || Math.abs(latNumber) > 90 || Math.abs(lngNumber) > 180) {
    return { error: "Latitude must be between −90 and 90 and longitude between −180 and 180." };
  }
  return { pin: { latitude: latNumber.toFixed(6), longitude: lngNumber.toFixed(6) } };
}
