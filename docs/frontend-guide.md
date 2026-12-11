# HMS Frontend & Google Maps Guide

Both `Frontend-app/` and `Frontend-web/` are built with **Expo SDK 54** and **Expo Router**.

---

## 1. `Frontend-web` vs `Frontend-app`

- **`Frontend-app/`** (Mobile): Targets iOS and Android via Expo (`react-native` `0.79.6`, `expo-router` `~5.1.6`). Uses `expo-secure-store` directly in `services/api.js`.
- **`Frontend-web/`** (Web & Cross-Platform): Targets browser (`react-native-web` `~0.21.0`) as well as Expo mobile (`expo-router` `~6.0.15`).
  - Uses a platform `Storage` adapter in `Frontend-web/app/lib/api.js` (`localStorage` on web, `expo-secure-store` on native).
  - Includes desktop/tablet sidebar navigation via `Frontend-web/components/WebNavigation.jsx` and responsive layout wrappers via `Frontend-web/components/WebContainer.jsx`.

### Route Groups (`Frontend-web/app/`)
- `index.jsx`, `Login.jsx`, `Usertype.jsx`: Welcome, sign-in, and registration role selector.
- `Onboarding/Tenant/*` & `Onboarding/Landlord/*`: Multi-step registration wizards.
- `(tenant)/*`: Student workspace (`Home`, `Search`, `Searchview`, `Saved`, `Applications`, `Applicationtype`, `ContractSign`, `Notifications`, `Profile`, `EditProfile`, `ChangePassword`, `DeleteAccount`).
- `(super_admin)/*`: Landlord workspace (`Home`, `Hostels`, `AddHostel`, `EditHostel`, `HostelDetails`, `Applications`, `ApplicationDetails`, `Payments`, `Analytics`, `Maintenance`, `Notifications`, `Profile`).
- `(admin)/*`: Prototype/unwired manager screens (`AdminHome.jsx` references `getAssignedHostels` and `getAdminStats`, which are not defined in `app/lib/api.js`).

---

## 2. Google Maps Integration (`Frontend-web`)

Google Maps is integrated into `Frontend-web` without requiring native Maps SDK builds or backend schema changes:

- **Reusable Component**: `Frontend-web/components/HostelMap.jsx`
  - **Web (`Platform.OS === 'web'`)**: Renders a responsive `<iframe>` with `loading="lazy"`.
  - **Native**: Lazy-requires `react-native-webview` to display the same Google Maps embed URL.
  - **External Actions**: Provides **Open in Maps** (`https://www.google.com/maps/search/?api=1&query=...`) and **Directions** (`https://www.google.com/maps/dir/?api=1&destination=...`) buttons.
- **Integrated Screens**:
  - **Tenant Hostel Details** (`Frontend-web/app/(tenant)/Searchview.jsx`): Clicking **View Map** in the location row smoothly scrolls to the **Location & Map** section rendering `<HostelMap />`.
  - **Landlord Hostel Details** (`Frontend-web/app/(super_admin)/HostelDetails.jsx`): Displays **View Map** in the location header and an inline **Location & Map** section.

### Optional Google Maps API Key Configuration
`HostelMap.jsx` works out of the box using Google Maps' keyless embed query URL. To use the official Google Maps Embed API v1 instead, set `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` before starting `Frontend-web`:

```bash
EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your_api_key npx expo start --web
```

Or add `"googleMapsApiKey": "your_api_key"` under `expo.extra` in `Frontend-web/app.json`.

---

## 3. API Base URL Resolution

- **`Frontend-web/app/lib/api.js`**: Defaults to `Constants.expoConfig?.extra?.apiUrl || global.API_URL || "http://localhost:8000"`.
- **`Frontend-app/services/api.js`**: Checks `EXPO_PUBLIC_API_BASE_URL`, `expo.extra.apiUrl`, Expo Metro `hostUri` LAN IP auto-detection, and falls back to `http://127.0.0.1:8000`.
- Remember to add your web origin (for example `http://localhost:8081`) to `CORS_ALLOWED_ORIGINS` and host to `ALLOWED_HOSTS` in `Backend/HMS/settings.py`.
