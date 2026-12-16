import React, { createContext, useContext } from 'react';

/** A colour family for badges, chips and notices: soft background, border,
 *  accent (icons, accent text) and strong text readable on the background. */
export interface Tone {
  bg: string;
  border: string;
  accent: string;
  text: string;
}

export type ToneName = 'blue' | 'red' | 'indigo' | 'amber' | 'cyan' | 'green' | 'purple';

export interface AppThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceVariant: string; // Alias for surfaceSubtle
  surfaceHighlight: string;
  card: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textTertiary: string; // Alias for textMuted
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryText: string;
  success: string;
  successLight: string;
  successBorder: string;   // banner border on successLight
  successText: string;     // banner heading on successLight
  successTextMuted: string; // banner body text on successLight
  warning: string;
  warningLight: string;
  warningBorder: string;
  warningText: string;
  danger: string;
  dangerLight: string;
  info: string;
  infoLight: string;
  override: string;
  overrideLight: string;
  tabBar: string;
  tabBarBorder: string;
  badgeBg: string;
  tones: Record<ToneName, Tone>;
}

export const lightTheme: AppThemeColors = {
  isDark: false,
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  surfaceVariant: '#F1F5F9',
  surfaceHighlight: '#E2E8F0',
  card: '#FFFFFF',
  border: '#E2E8F0',
  borderSubtle: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  textTertiary: '#64748B',
  primary: '#2563EB',      // Sapphire / Royal Cobalt Blue
  primaryDark: '#1D4ED8',
  primaryLight: '#EFF6FF',
  primaryText: '#FFFFFF',
  success: '#059669',      // Emerald
  successLight: '#ECFDF5',
  successBorder: '#6EE7B7',
  successText: '#065F46',
  successTextMuted: '#047857',
  warning: '#D97706',      // Warm Amber
  warningLight: '#FFFBEB',
  warningBorder: '#FCD34D',
  warningText: '#92400E',
  danger: '#DC2626',       // Crimson Red
  dangerLight: '#FEF2F2',
  info: '#0284C7',         // Sky Blue
  infoLight: '#F0F9FF',
  override: '#4F46E5',     // Indigo Accent
  overrideLight: '#EEF2FF',
  tabBar: '#FFFFFF',
  tabBarBorder: '#E2E8F0',
  badgeBg: '#F1F5F9',
  tones: {
    blue: { bg: '#DBEAFE', border: '#93C5FD', accent: '#2563EB', text: '#1E40AF' },
    red: { bg: '#FEE2E2', border: '#FECACA', accent: '#DC2626', text: '#B91C1C' },
    indigo: { bg: '#E0E7FF', border: '#A5B4FC', accent: '#4F46E5', text: '#3730A3' },
    amber: { bg: '#FEF3C7', border: '#FCD34D', accent: '#D97706', text: '#92400E' },
    cyan: { bg: '#CFFAFE', border: '#67E8F9', accent: '#0891B2', text: '#155E75' },
    green: { bg: '#D1FAE5', border: '#6EE7B7', accent: '#059669', text: '#065F46' },
    purple: { bg: '#EDE9FE', border: '#C4B5FD', accent: '#7C3AED', text: '#5B21B6' },
  },
};

export const darkTheme: AppThemeColors = {
  isDark: true,
  background: '#0B0F19',  // Deep Midnight Slate
  surface: '#151E2E',     // Elevated Dark Card
  surfaceSubtle: '#1C2638',
  surfaceVariant: '#1C2638',
  surfaceHighlight: '#24324A',
  card: '#151E2E',
  border: '#24324A',
  borderSubtle: '#1A2332',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textTertiary: '#94A3B8',
  primary: '#3B82F6',      // Bright Cobalt Blue
  primaryDark: '#2563EB',
  primaryLight: '#172554',
  primaryText: '#FFFFFF',
  success: '#10B981',      // Vibrant Mint/Emerald
  successLight: '#064E3B',
  successBorder: '#047857',
  successText: '#D1FAE5',
  successTextMuted: '#A7F3D0',
  warning: '#F59E0B',      // Warm Gold/Amber
  warningLight: '#451A03',
  warningBorder: '#92400E',
  warningText: '#FDE68A',
  danger: '#EF4444',       // Crimson
  dangerLight: '#450A0A',
  info: '#38BDF8',         // Sky Blue
  infoLight: '#082F49',
  override: '#818CF8',     // Light Indigo
  overrideLight: '#1E1B4B',
  tabBar: '#111827',
  tabBarBorder: '#1F2937',
  badgeBg: '#1E293B',
  tones: {
    blue: { bg: '#172554', border: '#1E40AF', accent: '#60A5FA', text: '#BFDBFE' },
    red: { bg: '#450A0A', border: '#991B1B', accent: '#F87171', text: '#FECACA' },
    indigo: { bg: '#1E1B4B', border: '#3730A3', accent: '#818CF8', text: '#C7D2FE' },
    amber: { bg: '#451A03', border: '#92400E', accent: '#FBBF24', text: '#FDE68A' },
    cyan: { bg: '#083344', border: '#155E75', accent: '#22D3EE', text: '#A5F3FC' },
    green: { bg: '#064E3B', border: '#047857', accent: '#34D399', text: '#A7F3D0' },
    purple: { bg: '#2E1065', border: '#5B21B6', accent: '#A78BFA', text: '#DDD6FE' },
  },
};

export const ThemeContext = createContext<{ colors: AppThemeColors; isDark: boolean }>({
  colors: lightTheme,
  isDark: false,
});

export const useTheme = () => useContext(ThemeContext);
