import React, { useEffect } from 'react';
import { View, StyleSheet, StatusBar, BackHandler, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileSchedule } from '../context/MobileScheduleContext';
import { useTheme } from '../theme/theme';
import { Header } from './components/Header';
import { tabAfterBackPress } from './backNavigation';
import { TabBar } from './components/TabBar';

// Screens
import { OnboardingScreen } from './screens/OnboardingScreen';
import { TodayScreen } from './screens/TodayScreen';
import { TomorrowScreen } from './screens/TomorrowScreen';
import { TimetableScreen } from './screens/TimetableScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { ChangesScreen } from './screens/ChangesScreen';
import { SettingsScreen } from './screens/SettingsScreen';

export const MobileApp: React.FC = () => {
  const { hasOnboarded, activeTab, setActiveTab, isLoading } = useMobileSchedule();
  const { colors, isDark } = useTheme();

  // Android back button: return to Today from other tabs; on Today (or
  // during onboarding) let the system close the app. Android only: there is
  // no back button on iOS, and react-native-web logs an error if used.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!hasOnboarded) return false;
      const next = tabAfterBackPress(activeTab);
      if (next === null) return false;
      setActiveTab(next);
      return true;
    });
    return () => sub.remove();
  }, [hasOnboarded, activeTab, setActiveTab]);

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      </View>
    );
  }

  // Show onboarding screen on clean install until completed
  if (!hasOnboarded) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <OnboardingScreen />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      
      {/* App Header */}
      <Header />


      {/* Active Screen View */}
      <View style={styles.screenContainer}>
        {activeTab === 'today' && <TodayScreen />}
        {activeTab === 'tomorrow' && <TomorrowScreen />}
        {activeTab === 'timetable' && <TimetableScreen />}
        {activeTab === 'calendar' && <CalendarScreen />}
        {activeTab === 'changes' && <ChangesScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      {/* Persistent Bottom Tab Bar */}
      <TabBar />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenContainer: {
    flex: 1,
  },
});
