/**
 * @fileoverview Cross-platform API client for Frontend-web (Expo Router / React Native Web).
 * Handles JWT token persistence (localStorage on web, Expo SecureStore on native),
 * automatic 401 token refresh queueing, multipart registration uploads, and REST wrappers.
 */

import axios from "axios";
import { Platform } from "react-native";
import Constants from "expo-constants";

// ==========================================
// STORAGE ADAPTER - Works on Web & Mobile
// ==========================================

/**
 * Storage abstraction that delegates to `localStorage` on web and
 * `expo-secure-store` on native iOS/Android builds.
 */
export const Storage = {
  async getItem(key) {
    if (Platform.OS === 'web') {
      // Use localStorage on web
      try {
        return localStorage.getItem(key);
      } catch (e) {
        console.error('LocalStorage getItem error:', e);
        return null;
      }
    } else {
      // Use SecureStore on native
      const SecureStore = require('expo-secure-store');
      try {
        return await SecureStore.getItemAsync(key);
      } catch (e) {
        console.error('SecureStore getItem error:', e);
        return null;
      }
    }
  },

  async setItem(key, value) {
    if (Platform.OS === 'web') {
      // Use localStorage on web
      try {
        localStorage.setItem(key, value);
      } catch (e) {
        console.error('LocalStorage setItem error:', e);
      }
    } else {
      // Use SecureStore on native
      const SecureStore = require('expo-secure-store');
      try {
        await SecureStore.setItemAsync(key, value);
      } catch (e) {
        console.error('SecureStore setItem error:', e);
      }
    }
  },

  async deleteItem(key) {
    if (Platform.OS === 'web') {
      // Use localStorage on web
      try {
        localStorage.removeItem(key);
      } catch (e) {
        console.error('LocalStorage deleteItem error:', e);
      }
    } else {
      // Use SecureStore on native
      const SecureStore = require('expo-secure-store');
      try {
        await SecureStore.deleteItemAsync(key);
      } catch (e) {
        console.error('SecureStore deleteItem error:', e);
      }
    }
  },
};

// ==========================================
// API CONFIGURATION
// ==========================================

const EXPO_EXTRA = Constants.expoConfig?.extra || {};
const configuredApi = process.env.EXPO_PUBLIC_API_BASE_URL || EXPO_EXTRA.apiUrl;

function validateApiBase(url) {
  if (!__DEV__ && url && !/^https:\/\/[^/]+/i.test(url)) {
    throw new Error("Set EXPO_PUBLIC_API_BASE_URL to the HTTPS API address for release builds.");
  }
  return url.replace(/\/+$/, "");
}

export let API_BASE = validateApiBase(
  configuredApi || (__DEV__ ? global.API_URL || "http://localhost:8000" : ""),
);

export function setApiBase(url) {
  API_BASE = validateApiBase(url);
  client.defaults.baseURL = API_BASE;
}

// ==========================================
// AXIOS CLIENT
// ==========================================

const client = axios.create({
  baseURL: API_BASE,
  allowAbsoluteUrls: false,
  timeout: 20000,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
});

let authVersion = 0;
let refreshRequest = null;
const sessionExpiryListeners = new Set();

export function onSessionExpired(listener) {
  sessionExpiryListeners.add(listener);
  return () => sessionExpiryListeners.delete(listener);
}

function requireCurrentSession(version) {
  if (version !== authVersion) throw new axios.CanceledError("The session changed.");
}

client.interceptors.request.use(async (config) => {
  if (!__DEV__ && typeof window !== "undefined" && window.location.protocol !== "https:") {
    throw new Error("Open the HMS website over HTTPS.");
  }
  if (config.skipAuth) return config;
  config.authVersion ??= authVersion;
  requireCurrentSession(config.authVersion);
  const access = await Storage.getItem("accessToken");
  requireCurrentSession(config.authVersion);
  if (access) config.headers.Authorization = `Bearer ${access}`;
  return config;
});

async function expireSession(version) {
  if (version !== authVersion) return;
  await clearAuthTokens();
  if (authVersion === version + 1) {
    sessionExpiryListeners.forEach((listener) => listener());
  }
}

async function refreshAccessToken(version) {
  const refresh = await Storage.getItem("refreshToken");
  requireCurrentSession(version);
  if (!refresh) {
    await expireSession(version);
    throw new Error("Your session has expired.");
  }

  try {
    const { data } = await client.post("/api/token/refresh/", { refresh }, { skipAuth: true });
    requireCurrentSession(version);
    await Storage.setItem("accessToken", data.access);
  } catch (error) {
    if ([400, 401].includes(error.response?.status)) await expireSession(version);
    throw error;
  }
}

function refreshFor(version) {
  if (refreshRequest?.version === version) return refreshRequest.promise;

  const request = {
    version,
    promise: refreshAccessToken(version).finally(() => {
      if (refreshRequest === request) refreshRequest = null;
    }),
  };
  refreshRequest = request;
  return request.promise;
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    if (!request || request.skipAuth || request._retry || error.response?.status !== 401) throw error;

    requireCurrentSession(request.authVersion);
    await refreshFor(request.authVersion);
    request._retry = true;
    return client(request);
  }
);

// ==========================================
// TOKEN HELPERS
// ==========================================

export async function setAuthTokens({ access, refresh }) {
  authVersion += 1;
  await Promise.all([
    access && Storage.setItem("accessToken", access),
    refresh && Storage.setItem("refreshToken", refresh),
  ]);
}

export async function getAuthToken() {
  return await Storage.getItem("accessToken");
}

export async function clearAuthTokens() {
  authVersion += 1;
  await Promise.all([Storage.deleteItem("accessToken"), Storage.deleteItem("refreshToken")]);
}

export async function completeAuthWipe() {
  await clearAuthTokens();
  await Promise.all(["userProfile", "userId", "userName"].map((key) => Storage.deleteItem(key)));
  return true;
}

// ==========================================
// AUTH ENDPOINTS
// ==========================================

/**
 * Authenticates a user with email or username and persists returned JWT tokens.
 *
 * @param {string} identifier - Email address or username.
 * @param {string} password - Account password.
 * @returns {Promise<{access: string, refresh: string}>} JWT token pair response data.
 */
export async function loginRequest(identifier, password) {
  const payload = { password };
  if (identifier && typeof identifier === "string" && identifier.includes("@")) {
    payload.email = identifier;
  } else {
    payload.username = identifier;
  }

  const res = await client.post("/api/token/", payload, { skipAuth: true });
  const { access, refresh } = res.data;
  await setAuthTokens({ access, refresh });
  return res.data;
}

/**
 * Blacklists the stored refresh token on the backend and clears local auth tokens.
 */
export async function logoutRequest() {
  const refresh = await Storage.getItem("refreshToken");
  await clearAuthTokens();
  if (!refresh) return;

  try {
    await client.post("/api/auth/logout/", { refresh }, { timeout: 5000, skipAuth: true });
  } catch (error) {
    if (![400, 401].includes(error.response?.status)) {
      console.warn("Signed out locally. The server could not confirm revocation.");
    }
  }
}

// ==========================================
// REGISTER LANDLORD
// ==========================================

/**
 * Registers a new landlord ('SuperAdmin') account using multipart form data,
 * supporting both browser File objects and native file URIs for profile/signature images.
 *
 * @param {object} payload - Landlord profile, NRC, and payout fields.
 * @param {string|File|null} [profileImageUri=null] - Profile picture URI or File.
 * @param {string|File|null} [signatureUri=null] - Digital signature image URI or File.
 * @returns {Promise<import("axios").AxiosResponse>}
 */
export function registerLandlord(payload = {}, profileImageUri = null, signatureUri = null) {
  return postRegistration("/api/register/landlord/", payload, [
    ["profile_picture", profileImageUri, "profile"],
    ["landlord_signature", signatureUri, "signature"],
  ]);
}

async function postRegistration(path, payload, images) {
  const formData = new FormData();
  for (const [key, field] of Object.entries(payload)) {
    const value = Array.isArray(field) ? field[0] : field;
    if (value == null || value === "") continue;
    const text = String(value);
    formData.append(key, key === "password" || key === "password2" ? text : text.trim());
  }

  for (const [field, uri, name] of images) {
    if (!uri) continue;
    if (Platform.OS === "web") {
      const file = uri instanceof File ? uri : await (await fetch(uri)).blob();
      const extension = file.type === "image/png" ? "png" : "jpg";
      formData.append(field, file, `${name}.${extension}`);
    } else {
      const extension = /\.jpe?g(?:\?|$)/i.test(uri) ? "jpg" : "png";
      formData.append(field, {
        uri,
        name: `${name}.${extension}`,
        type: extension === "png" ? "image/png" : "image/jpeg",
      });
    }
  }

  return client.post(path, formData, {
    headers: { "Content-Type": "multipart/form-data" },
    skipAuth: true,
    timeout: 30000,
  });
}

// ==========================================
// REGISTER TENANT
// ==========================================

/**
 * Registers a new student tenant account using multipart form data,
 * supporting both browser File objects and native file URIs for profile and student ID images.
 *
 * @param {object} payload - Tenant profile, university, and emergency contact fields.
 * @param {string|File|null} [profileImageUri=null] - Profile picture URI or File.
 * @param {string|File|null} [studentIdImageUri=null] - Student ID image URI or File.
 * @returns {Promise<import("axios").AxiosResponse>}
 */
export function registerTenant(payload = {}, profileImageUri = null, studentIdImageUri = null) {
  return postRegistration("/api/register/tenant/", payload, [
    ["profile_picture", profileImageUri, "profile"],
    ["studentid", studentIdImageUri, "student_id"],
  ]);
}

// ==========================================
// PROFILE ENDPOINTS
// ==========================================

export async function loadPrivateImage(uri) {
  if (!uri) return null;
  const match = uri.match(/^(?:https?:\/\/[^/]+)?(\/media\/(?:student_IDs|landlord_signatures|reports)\/[^?#]+)$/i);
  if (!match) return uri;

  const { data } = await client.get(match[1], { responseType: "blob" });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(data);
  });
}

export function getProfile() {
  return client.get("/api/profile/");
}

export function updateProfile(formData) {
  return client.patch("/api/profile/", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
}

// ==========================================
// PASSWORD MANAGEMENT
// ==========================================

export function changePassword(passwordData) {
  return client.post("/api/auth/password-change/", passwordData);
}

export function deleteAccount(currentPassword) {
  return client.delete("/api/auth/delete-account/", { data: { current_password: currentPassword } });
}

export function resetPasswordRequest(email) {
  return client.post("/api/auth/password-reset/", { email }, { skipAuth: true });
}

export function resetPasswordVerify(email, code) {
  return client.post("/api/auth/password-reset/verify/", { email, code }, { skipAuth: true });
}

export function resetPasswordConfirm(email, code, newPassword, confirmPassword) {
  return client.post("/api/auth/password-reset/confirm/", {
    email,
    code,
    new_password: newPassword,
    confirm_password: confirmPassword,
  }, { skipAuth: true });
}

export function getApiError(error, fallback) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    const message = Object.values(data).flat().find((value) => typeof value === "string");
    if (message) return message;
  }
  return fallback;
}

// ==========================================
// HOSTEL BLOCKS
// ==========================================

export function getHostelBlocks(filters = {}) {
  return client.get("/api/hostel_blocks/", { params: filters });
}

export function getMyHostelBlocks(filters = {}) {
  return client.get("/api/my_hostel_blocks/", { params: filters });
}

export function createHostelBlock(formData) {
  return client.post("/api/hostel_blocks/create/", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
}

export function getHostelBlock(blockId) {
  return client.get(`/api/hostel_block/${blockId}/`);
}

export function updateHostelBlock(blockId, payload) {
  return client.patch(`/api/hostel_block/${blockId}/`, payload);
}

export function deleteHostelBlock(blockId) {
  return client.delete(`/api/hostel_block/${blockId}/`);
}

// ==========================================
// ROOMS
// ==========================================

export function getRooms(blockId, filters = {}) {
  return client.get(`/api/hostel_blocks/${blockId}/rooms/`, { params: filters });
}

export function createRoom(blockId, payload) {
  return client.post(`/api/hostel_blocks/${blockId}/rooms/`, payload);
}

export function getRoom(roomId) {
  return client.get(`/api/rooms/${roomId}/`);
}

export function updateRoom(roomId, payload) {
  return client.put(`/api/rooms/${roomId}/`, payload);
}

export function deleteRoom(roomId) {
  return client.delete(`/api/rooms/${roomId}/`);
}

// ==========================================
// BEDSPACES
// ==========================================

export function getBedspaces(roomId, filters = {}) {
  return client.get(`/api/rooms/${roomId}/bedspaces/`, { params: filters });
}

export function createBedspace(roomId, payload) {
  return client.post(`/api/rooms/${roomId}/bedspaces/`, payload);
}

export function getBedspace(bedspaceId) {
  return client.get(`/api/bedspace/${bedspaceId}/`);
}

export function updateBedspace(bedspaceId, payload) {
  return client.put(`/api/bedspace/${bedspaceId}/`, payload);
}

export function deleteBedspace(bedspaceId) {
  return client.delete(`/api/bedspace/${bedspaceId}/`);
}

// ==========================================
// APPLICATIONS
// ==========================================

export function createApplication(payload) {
  return client.post("/apply/apply/", payload);
}

export function getGroupApplications() {
  return client.get("/apply/group-applications/");
}

export function createGroupApplication(block) {
  return client.post("/apply/group-applications/", { block });
}

export function getGroupApplication(groupId) {
  return client.get(`/apply/group-applications/${encodeURIComponent(groupId)}/`);
}

export function updateGroupApplication(groupId, action) {
  return client.post(`/apply/group-applications/${encodeURIComponent(groupId)}/`, { action });
}

export function acceptApplication(applicationId) {
  return client.post(`/apply/application/${applicationId}/accept/`);
}

export function declineApplication(applicationId, reason) {
  return client.post(`/apply/application/${applicationId}/decline/`, { reason });
}

export function getMyApplications(filters = {}) {
  return client.get("/apply/my-applications/", { params: filters });
}

export function getLandlordApplications(filters = {}) {
  return client.get("/apply/landlord/applications/", { params: filters });
}

export function reviewApplication(applicationId, payload) {
  return client.post(`/apply/application/${applicationId}/review/`, payload);
}

export function cancelApplication(applicationId) {
  return client.post(`/apply/application/${applicationId}/cancel/`);
}

export function getApplicantProfile(applicationId) {
  return client.get(`/apply/application/${applicationId}/applicant-profile/`);
}

// ==========================================
// NOTIFICATIONS
// ==========================================

export function getNotifications(unreadOnly = false) {
  return client.get("/api/notifications/", { params: { unread_only: unreadOnly } });
}

export function getNotificationCount() {
  return client.get("/api/notification/count/");
}

export function markNotificationsRead(notificationIds = [], markAll = false) {
  return client.post("/api/notifications/mark-read/", {
    notification_ids: notificationIds,
    mark_all: markAll,
  });
}

// ==========================================
// CONTRACTS
// ==========================================

export function getHostelContractTemplate(hostelId) {
  return client.get(`/apply/contract-templates/hostels/${hostelId}/`);
}

export function updateHostelContractTemplate(hostelId, template) {
  return client.patch(`/apply/contract-templates/hostels/${hostelId}/`, template);
}

export function getSignedContractPdf(contractId) {
  return client.get(`/apply/contracts/${contractId}/download/`, { responseType: "blob" });
}

export function getContractTemplates(filters = {}) {
  return client.get("/apply/contract-templates/", { params: filters });
}

export function createContractTemplate(payload) {
  return client.post("/apply/contract-templates/create/", payload);
}

export function createContract(payload) {
  return client.post("/apply/contracts/create/", payload);
}

export function getContract(contractId) {
  return client.get(`/apply/contracts/${contractId}/`);
}

export function fillContract(contractId, payload) {
  return client.patch(`/apply/contracts/${contractId}/fill/`, payload);
}

export function finalizeContract(contractId, formData) {
  return client.post(`/apply/contracts/${contractId}/finalize/`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export function payContract(contractId, payload) {
  return client.post(`/apply/contracts/${contractId}/pay/`, payload);
}

// ==========================================
// WISHLIST
// ==========================================

export function getWishlist() {
  return client.get('/api/wishlist/');
}

export function addToWishlist(blockId) {
  return client.post('/api/wishlist/add/', { block_id: blockId });
}

export function removeFromWishlist(blockId) {
  return client.post('/api/wishlist/remove/', { block_id: blockId });
}

// ==========================================
// PAYMENTS & FINANCIAL REPORTS
// ==========================================

export function initiatePayment(contractId, paymentMethod, phoneNumber, renewalId) {
  return client.post("/api/payments/initiate/", {
    contract_id: contractId,
    ...(renewalId ? { renewal_id: renewalId } : {}),
    payment_method: paymentMethod,
    ...(phoneNumber ? { phone_number: phoneNumber } : {}),
  });
}

export function verifyPayment(reference) {
  return client.get(`/api/payments/verify/${encodeURIComponent(reference)}/`);
}

export function getPaymentHistory(filters = {}) {
  return client.get("/api/payments/history/", { params: filters });
}

export function getLandlordPaymentHistory(filters = {}) {
  return client.get("/api/payments/landlord/history/", { params: filters });
}

export function getRentDueReport() {
  return client.get("/api/reports/rent-due/");
}

export function getFinancialReport(filters = {}) {
  return client.get("/apply/api/reports/financial/", { params: filters });
}

// ==========================================
// DAMAGE REPORTS (MAINTENANCE)
// ==========================================

export function getMyDamageReports() {
  return client.get("/reports/api/damage-reports/my/");
}

export function createDamageReport(formData) {
  return client.post("/reports/api/damage-reports/create/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export function getLandlordDamageReports(params = {}) {
  return client.get("/reports/api/damage-reports/landlord/", { params });
}

export function addDamageReportNote(reportId, landlord_note) {
  return client.patch(`/reports/api/damage-reports/${reportId}/add-note/`, { landlord_note });
}

export function startDamageFix(reportId) {
  return client.patch(`/reports/api/damage-reports/${reportId}/start-fix/`);
}

export function resolveDamageReport(reportId) {
  return client.patch(`/reports/api/damage-reports/${reportId}/resolve/`);
}

export function deleteDamageReport(reportId) {
  return client.delete(`/reports/api/damage-reports/${reportId}/delete/`);
}

export function getManagedHostels() {
  return client.get("/api/room-management/");
}

const roomManagementUrl = (hostelId) => `/api/room-management/${hostelId}/`;

export function getManagedHostel(hostelId) {
  return client.get(roomManagementUrl(hostelId));
}

export function setManagedCaretaker(hostelId, email) {
  return client.patch(roomManagementUrl(hostelId), { email });
}

export function createManagedRoom(hostelId, room) {
  return client.post(`${roomManagementUrl(hostelId)}rooms/`, room);
}

export function deleteManagedRoom(hostelId, roomId) {
  return client.delete(`${roomManagementUrl(hostelId)}rooms/${roomId}/`);
}

export function addManagedBed(hostelId, roomId, label) {
  return client.post(`${roomManagementUrl(hostelId)}rooms/${roomId}/beds/`, { label });
}

export function deleteManagedBed(hostelId, bedId) {
  return client.delete(`${roomManagementUrl(hostelId)}beds/${bedId}/`);
}

export function setManagedBedAssignment(hostelId, applicationId, bedspaceId) {
  return client.put(`${roomManagementUrl(hostelId)}assignments/${applicationId}/`, {
    bedspace_id: bedspaceId,
  });
}

export function recordManagedMoveOut(hostelId, applicationId) {
  return client.post(roomManagementUrl(hostelId) + "tenancies/" + applicationId + "/move-out/");
}

export function recordManagedRenewal(hostelId, applicationId, renewal) {
  return client.post(roomManagementUrl(hostelId) + "tenancies/" + applicationId + "/renewals/", renewal);
}

export function getHostelReviews(hostelId, page = 1) {
  return client.get(`/api/hostel_block/${hostelId}/reviews/`, { params: { page } });
}

export function putHostelReview(hostelId, review) {
  return client.put(`/api/hostel_block/${hostelId}/reviews/`, review);
}

export function deleteHostelReview(hostelId) {
  return client.delete(`/api/hostel_block/${hostelId}/reviews/`);
}

export function getCaretakerApplications(hostelId) {
  return client.get("/api/caretaker/applications/", { params: { block_id: hostelId } });
}

export function recommendCaretakerApplication(applicationId, recommendation, reason) {
  return client.post(`/api/caretaker/applications/${applicationId}/recommend/`, { recommendation, reason });
}

export function getCaretakerDashboard() {
  return client.get("/api/caretaker/dashboard/");
}

export function getCaretakerOccupancy() {
  return client.get("/api/caretaker/occupancy/");
}

const caretakerHostelUrl = (hostelId) => `/api/caretaker/hostels/${hostelId}/`;

export function getCaretakerMaintenance(hostelId) {
  return client.get(`${caretakerHostelUrl(hostelId)}maintenance/`);
}

export function createCaretakerFault(hostelId, fault) {
  return client.post(`${caretakerHostelUrl(hostelId)}maintenance/`, fault);
}

export function updateCaretakerMaintenance(hostelId, reportId, update) {
  return client.patch(`${caretakerHostelUrl(hostelId)}maintenance/${reportId}/`, update);
}

export function getCaretakerAnnouncements(hostelId) {
  return client.get(`${caretakerHostelUrl(hostelId)}announcements/`);
}

export function createCaretakerAnnouncement(hostelId, announcement) {
  return client.post(`${caretakerHostelUrl(hostelId)}announcements/`, announcement);
}

export function getNotificationPreferences() {
  return client.get("/api/profile/notification-preferences/");
}

export function updateNotificationPreferences(preferences) {
  return client.patch("/api/profile/notification-preferences/", preferences);
}

export default client;

export function decideRenewal(id, decision, signedName) {
  return client.post(`/apply/renewals/${id}/decision/`, { decision, signed_name: signedName });
}
