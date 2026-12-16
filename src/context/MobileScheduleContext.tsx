import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { 
  mobileStorageService, 
  UserProfile, 
  AppStateData, 
  ThemePreference, 
  EMPTY_PROFILE 
} from '../storage/mobileStorage';
import { lightTheme, darkTheme, AppThemeColors, ThemeContext } from '../theme/theme';
import { WeeklyTimetable, TimetableClass } from '../types/timetable';
import { AcademicCalendar, CalendarEntry, TeachingPeriod } from '../types/calendar';
import { DateOverride } from '../types/override';
import { DailySchedule } from '../types/schedule';
import { getScheduleForDate } from '../core/scheduleEngine';
import { getTodayIsoString, addDays, resolveEffectiveNow } from '../core/timeUtils';
import { resolveImportBatch, resolveCalendarImportBatch } from '../core/importConflicts';

export type MobileTab = 'today' | 'tomorrow' | 'timetable' | 'calendar' | 'changes' | 'settings';

interface MobileScheduleContextType {
  // Onboarding
  hasOnboarded: boolean;
  isLoading: boolean;
  completeOnboarding: (userProfile?: Partial<UserProfile>) => Promise<void>;

  // Theme
  themePreference: ThemePreference;
  theme: AppThemeColors;
  setThemePreference: (pref: ThemePreference) => Promise<void>;

  // Active Navigation Tab
  activeTab: MobileTab;
  setActiveTab: (tab: MobileTab) => void;

  // The student's own data
  profile: UserProfile;
  timetable: WeeklyTimetable;
  calendar: AcademicCalendar;
  overrides: DateOverride[];

  // Time & Simulation
  activeDate: string;
  setActiveDate: (date: string) => void;
  isSimulationActive: boolean;
  simulatedDate?: string;
  simulatedTime?: string;
  setSimulatedDateTime: (date: string, time?: string) => void;
  clearSimulation: () => void;

  // Computed Schedules
  todaySchedule: DailySchedule;
  tomorrowSchedule: DailySchedule;
  getSchedule: (date: string) => DailySchedule;

  // CRUD for active data
  saveProfile: (profile: Partial<UserProfile>) => Promise<void>;
  addTimetableClass: (c: Omit<TimetableClass, 'id'>) => Promise<void>;
  updateTimetableClass: (c: TimetableClass) => Promise<void>;
  deleteTimetableClass: (id: string) => Promise<void>;
  importTimetableClasses: (classes: Omit<TimetableClass, 'id'>[], mode: 'replace' | 'append') => Promise<void>;
  addCalendarEntry: (entry: Omit<CalendarEntry, 'id'>) => Promise<void>;
  updateCalendarEntry: (entry: CalendarEntry) => Promise<void>;
  deleteCalendarEntry: (id: string) => Promise<void>;
  importCalendarEntries: (
    entries: Omit<CalendarEntry, 'id'>[],
    mode: 'replace' | 'append',
    teachingPeriod?: TeachingPeriod
  ) => Promise<void>;
  /** Set (or clear, with undefined) the first and last day of classes. */
  setTeachingPeriod: (period: TeachingPeriod | undefined) => Promise<void>;
  addOverride: (override: Omit<DateOverride, 'id' | 'createdAt'>) => Promise<void>;
  updateOverride: (override: DateOverride) => Promise<void>;
  deleteOverride: (id: string) => Promise<void>;
  exportBackupJson: () => string;
  importBackupJson: (json: string) => Promise<{ success: boolean; errors: string[] }>;
  clearActiveData: () => Promise<void>;
}

const MobileScheduleContext = createContext<MobileScheduleContextType | undefined>(undefined);

export const MobileScheduleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemColorScheme = useColorScheme();

  const [isLoading, setIsLoading] = useState(true);
  const [hasOnboarded, setHasOnboarded] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [activeTab, setActiveTab] = useState<MobileTab>('today');

  // The student's data (the only dataset; demo mode was removed)
  const [userData, setUserData] = useState<AppStateData>({
    profile: EMPTY_PROFILE,
    timetable: { id: 'usr-tt', name: 'My Schedule', academicTerm: '', classes: [] },
    calendar: { id: 'usr-cal', name: 'My Calendar', entries: [] },
    overrides: []
  });

  // Time & Simulation
  const [isSimulationActive, setIsSimulationActive] = useState(false);
  const [simulatedDate, setSimulatedDate] = useState<string | undefined>(undefined);
  const [simulatedTime, setSimulatedTime] = useState<string | undefined>(undefined);
  const [activeDate, setActiveDate] = useState(getTodayIsoString());
  const [tick, setTick] = useState(0);

  // Load state from local storage on mount
  useEffect(() => {
    async function init() {
      try {
        const onboarded = await mobileStorageService.getHasOnboarded();
        const theme = await mobileStorageService.getThemePreference();
        const loadedUserData = await mobileStorageService.loadUserData();

        setHasOnboarded(onboarded);
        setThemePref(theme);
        setUserData(loadedUserData);
      } catch (err) {
        console.error('Failed to init mobile storage', err);
      } finally {
        setIsLoading(false);
      }
    }
    init();
  }, []);

  // Timer tick for live progress and for rolling "today" over at midnight.
  // Also tick when the app returns to the foreground: timers are paused in
  // the background on mobile, so without this a resumed app could show a
  // stale day/time until the next interval fires.
  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 30000);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') setTick(t => t + 1);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  // Theme resolution
  const theme: AppThemeColors = useMemo(() => {
    if (themePref === 'dark') return darkTheme;
    if (themePref === 'light') return lightTheme;
    return systemColorScheme === 'dark' ? darkTheme : lightTheme;
  }, [themePref, systemColorScheme]);

  const activeDataset = userData;

  // Date and time are derived together from one instant and recomputed on
  // every tick, so "today" rolls over at midnight. (Previously the date was
  // memoised without the tick and stayed on the day the app was opened.)
  const { date: effectiveToday, time: effectiveTime } = useMemo(
    () => resolveEffectiveNow({ isSimulationActive, simulatedDate, simulatedTime }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isSimulationActive, simulatedDate, simulatedTime, tick]
  );

  const effectiveTomorrow = useMemo(() => addDays(effectiveToday, 1), [effectiveToday]);

  const getSchedule = (date: string): DailySchedule => {
    const timeForDate = date === effectiveToday ? effectiveTime : '08:00';
    return getScheduleForDate(
      date,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      timeForDate
    );
  };

  const todaySchedule = useMemo(() => {
    return getScheduleForDate(
      effectiveToday,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      effectiveTime
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveToday, activeDataset, effectiveTime, tick]);

  const tomorrowSchedule = useMemo(() => {
    return getScheduleForDate(
      effectiveTomorrow,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      '08:00'
    );
  }, [effectiveTomorrow, activeDataset]);

  // Mode operations
  const completeOnboarding = async (initialProfile?: Partial<UserProfile>) => {
    const updatedUser = {
      ...userData,
      profile: {
        ...userData.profile,
        ...initialProfile,
        createdAt: new Date().toISOString()
      }
    };
    await mobileStorageService.saveUserData(updatedUser);
    await mobileStorageService.setHasOnboarded(true);
    setUserData(updatedUser);
    setHasOnboarded(true);
  };

  const setThemePreference = async (pref: ThemePreference) => {
    await mobileStorageService.setThemePreference(pref);
    setThemePref(pref);
  };

  const setSimulatedDateTime = (date: string, time = '09:00') => {
    setIsSimulationActive(true);
    setSimulatedDate(date);
    setSimulatedTime(time);
    setActiveDate(date);
  };

  const clearSimulation = () => {
    setIsSimulationActive(false);
    setSimulatedDate(undefined);
    setSimulatedTime(undefined);
    setActiveDate(getTodayIsoString());
  };

  // CRUD Operations on Active Dataset
  const saveProfile = async (profileUpdate: Partial<UserProfile>) => {
    const updated = {
      ...activeDataset,
      profile: { ...activeDataset.profile, ...profileUpdate }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const addTimetableClass = async (c: Omit<TimetableClass, 'id'>) => {
    const newClass: TimetableClass = {
      ...c,
      id: `cls-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    };
    const updated = {
      ...activeDataset,
      timetable: {
        ...activeDataset.timetable,
        classes: [...activeDataset.timetable.classes, newClass]
      }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const updateTimetableClass = async (c: TimetableClass) => {
    const updated = {
      ...activeDataset,
      timetable: {
        ...activeDataset.timetable,
        classes: activeDataset.timetable.classes.map(item => (item.id === c.id ? c : item))
      }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const deleteTimetableClass = async (id: string) => {
    const updated = {
      ...activeDataset,
      timetable: {
        ...activeDataset.timetable,
        classes: activeDataset.timetable.classes.filter(item => item.id !== id)
      }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const importTimetableClasses = async (
    classes: Omit<TimetableClass, 'id'>[],
    mode: 'replace' | 'append'
  ) => {
    // Append drops classes whose schedule identity (weekday + time range +
    // course code) already exists, so re-importing the same PDF can never
    // double the timetable. Replace keeps the reviewed batch untouched — a
    // full overwrite is an explicit user decision.
    const batch = resolveImportBatch(activeDataset.timetable.classes, classes, mode);
    const newClasses: TimetableClass[] = batch.map((c, idx) => ({
      ...c,
      id: `cls-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
    }));
    const updated = {
      ...activeDataset,
      timetable: {
        ...activeDataset.timetable,
        classes:
          mode === 'replace'
            ? newClasses
            : [...activeDataset.timetable.classes, ...newClasses],
      },
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const addCalendarEntry = async (entry: Omit<CalendarEntry, 'id'>) => {
    const newEntry: CalendarEntry = {
      ...entry,
      id: `cal-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    };
    const updated = {
      ...activeDataset,
      calendar: {
        ...activeDataset.calendar,
        entries: [...activeDataset.calendar.entries, newEntry]
      }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const updateCalendarEntry = async (entry: CalendarEntry) => {
    const updated = {
      ...activeDataset,
      calendar: {
        ...activeDataset.calendar,
        entries: activeDataset.calendar.entries.map(e => (e.id === entry.id ? entry : e)),
      },
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const deleteCalendarEntry = async (id: string) => {
    const updated = {
      ...activeDataset,
      calendar: {
        ...activeDataset.calendar,
        entries: activeDataset.calendar.entries.filter(item => item.id !== id)
      }
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const importCalendarEntries = async (
    entries: Omit<CalendarEntry, 'id'>[],
    mode: 'replace' | 'append',
    teachingPeriod?: TeachingPeriod
  ) => {
    // Append skips entries identical to a stored one (see importConflicts),
    // so importing the same calendar twice can never double it.
    const batch = resolveCalendarImportBatch(activeDataset.calendar.entries, entries, mode);
    const newEntries: CalendarEntry[] = batch.map((e, idx) => ({
      ...e,
      id: `cal-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
    }));
    const updated = {
      ...activeDataset,
      calendar: {
        ...activeDataset.calendar,
        entries:
          mode === 'replace'
            ? newEntries
            : [...activeDataset.calendar.entries, ...newEntries],
        // A period chosen in the import review wins; otherwise keep the
        // existing one in both modes.
        ...(teachingPeriod ? { teachingPeriod } : {}),
      },
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const addOverride = async (override: Omit<DateOverride, 'id' | 'createdAt'>) => {
    const newOverride: DateOverride = {
      ...override,
      id: `ovr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString()
    };
    const updated = {
      ...activeDataset,
      overrides: [newOverride, ...activeDataset.overrides]
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const updateOverride = async (override: DateOverride) => {
    const updated = {
      ...activeDataset,
      overrides: activeDataset.overrides.map(o => (o.id === override.id ? override : o))
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const deleteOverride = async (id: string) => {
    const updated = {
      ...activeDataset,
      overrides: activeDataset.overrides.filter(o => o.id !== id)
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const clearActiveData = async () => {
    const blank: AppStateData = {
      profile: EMPTY_PROFILE,
      timetable: { id: 'usr-tt', name: 'My Schedule', academicTerm: '', classes: [] },
      calendar: { id: 'usr-cal', name: 'My Calendar', entries: [] },
      overrides: []
    };
    setUserData(blank);
    await mobileStorageService.saveUserData(blank);
  };

  const setTeachingPeriod = async (period: TeachingPeriod | undefined) => {
    const { teachingPeriod: _old, ...rest } = activeDataset.calendar;
    const updated = {
      ...activeDataset,
      calendar: period ? { ...rest, teachingPeriod: period } : rest,
    };
    setUserData(updated);
    await mobileStorageService.saveUserData(updated);
  };

  const exportBackupJson = () => {
    return mobileStorageService.exportBackup(activeDataset);
  };

  const importBackupJson = async (json: string) => {
    const res = mobileStorageService.validateAndParseBackup(json);
    if (!res.success || !res.data) {
      return { success: false, errors: res.errors };
    }
    setUserData(res.data);
    await mobileStorageService.saveUserData(res.data);
    return { success: true, errors: [] };
  };

  return (
    <MobileScheduleContext.Provider
      value={{
        hasOnboarded,
        isLoading,
        completeOnboarding,
        themePreference: themePref,
        theme,
        setThemePreference,
        activeTab,
        setActiveTab,
        profile: activeDataset.profile,
        timetable: activeDataset.timetable,
        calendar: activeDataset.calendar,
        overrides: activeDataset.overrides,
        activeDate,
        setActiveDate,
        isSimulationActive,
        simulatedDate,
        simulatedTime,
        setSimulatedDateTime,
        clearSimulation,
        todaySchedule,
        tomorrowSchedule,
        getSchedule,
        saveProfile,
        addTimetableClass,
        updateTimetableClass,
        deleteTimetableClass,
        importTimetableClasses,
        addCalendarEntry,
        updateCalendarEntry,
        deleteCalendarEntry,
        importCalendarEntries,
        setTeachingPeriod,
        addOverride,
        updateOverride,
        deleteOverride,
        exportBackupJson,
        importBackupJson,
        clearActiveData
      }}
    >
      <ThemeContext.Provider value={{ colors: theme, isDark: theme.isDark }}>
        {children}
      </ThemeContext.Provider>
    </MobileScheduleContext.Provider>
  );
};

export const useMobileSchedule = () => {
  const context = useContext(MobileScheduleContext);
  if (!context) {
    throw new Error('useMobileSchedule must be used within MobileScheduleProvider');
  }
  return context;
};
