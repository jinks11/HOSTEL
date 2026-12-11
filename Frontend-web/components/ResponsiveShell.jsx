/**
 * @fileoverview Responsive application shell for Frontend-web.
 * On desktop web (`width > 768`), renders the persistent `WebNavigation` sidebar
 * alongside width-constrained content (`WebContainer`). On mobile or narrow viewports,
 * renders full-width content with the appropriate bottom navigation bar.
 */

import React from "react";
import { View, StyleSheet, Platform, useWindowDimensions } from "react-native";
import WebNavigation from "./WebNavigation";
import WebContainer from "./WebContainer";
import BottomNav from "./BottomNav";
import AdminBottomNav from "./AdminBottomNav";
import LandlordBottomNav from "./LandlordBottomNav";
import { useTheme } from "../contexts/ThemeContext";

/**
 * Wraps a screen in a responsive desktop/mobile navigation shell.
 *
 * @param {object} props
 * @param {"tenant"|"super_admin"|"admin"} [props.userType="super_admin"]
 * @param {number} [props.maxWidth=1160]
 * @param {boolean} [props.hideNav=false]
 * @param {React.ReactNode} props.children
 */
export default function ResponsiveShell({
  userType = "super_admin",
  maxWidth = 1160,
  hideNav = false,
  children,
}) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === "web" && width > 768;

  const renderBottomNav = () => {
    if (hideNav || isDesktopWeb) return null;
    if (userType === "super_admin") return <LandlordBottomNav />;
    if (userType === "tenant") return <BottomNav />;
    if (userType === "admin") return <AdminBottomNav />;
    return null;
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {!hideNav && isDesktopWeb && <WebNavigation userType={userType} />}
      <View style={styles.contentArea}>
        <WebContainer maxWidth={maxWidth} noPadding={!isDesktopWeb}>
          <View style={styles.inner}>{children}</View>
        </WebContainer>
      </View>
      {renderBottomNav()}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: Platform.OS === "web" ? "row" : "column",
    minHeight: Platform.OS === "web" ? "100vh" : undefined,
  },
  contentArea: {
    flex: 1,
    minWidth: 0,
  },
  inner: {
    flex: 1,
  },
});
