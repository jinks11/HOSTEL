/**
 * @fileoverview Global authentication context for Frontend-web.
 * Hydrates the user profile on startup using stored JWT tokens and exposes
 * login, logout, profile refresh, and full local auth-data wipe helpers.
 */

import React, { createContext, useContext, useEffect, useState } from "react";
import { loginRequest, logoutRequest, getProfile, getAuthToken, Storage, onSessionExpired, completeAuthWipe } from "../lib/api";

const AuthContext = createContext();

/**
 * Provides authenticated user state and auth lifecycle actions to child routes.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const refreshProfile = async () => {
    const res = await getProfile();
    setUser(res.data);
    return res.data;
  };

  useEffect(() => {
    const unsubscribe = onSessionExpired(() => setUser(null));
    (async () => {
      try {
        // Try to hydrate profile on startup.
        // If access token exists this will succeed.
        // If access is missing/expired but refresh exists, the client interceptor will
        // perform a refresh and retry the request.
        const [access, refresh] = await Promise.all([getAuthToken(), Storage.getItem("refreshToken")]);
        if (access || refresh) await refreshProfile();
      } catch {
        setUser(null);
      } finally {
        setLoadingAuth(false);
      }
    })();
    return unsubscribe;
  }, []);

  const login = async ({ username, password }) => {
    const tokens = await loginRequest(username, password);
    // loginRequest stores tokens; now hydrate profile
    await refreshProfile();
    return tokens;
  };

  const logout = async () => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
    }
  };

  const wipeAllAuthData = async () => {
    console.log("🧹 Wiping all auth data from context...");
    await completeAuthWipe();
    setUser(null);
    console.log("✅ All auth data wiped from context");
  };

  return (
    <AuthContext.Provider value={{ user, loadingAuth, login, logout, refreshProfile, wipeAllAuthData }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
export default AuthContext;