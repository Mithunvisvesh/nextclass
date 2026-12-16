import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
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
import { createDataStore, DataStore } from '../core/dataStore';
import { applyElectiveChoice } from '../core/electives';
import { studentCohortFromProfile, StudentCohort } from '../core/cohort';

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
  /** Semester and UG/PG read from the profile; decides which calendar events apply. */
  studentCohort: StudentCohort;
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
  /** Fill every class of an elective slot (e.g. "PE I") with the chosen course. */
  chooseElective: (slot: string, courseCode: string) => Promise<void>;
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

  // Every change goes through this store, which always starts from the
  // latest data and saves in order (see core/dataStore). Building updates
  // from `userData` captured in a render could undo an earlier change made
  // moments before, e.g. the profile saved during onboarding.
  const storeRef = useRef<DataStore<AppStateData> | null>(null);
  if (!storeRef.current) {
    storeRef.current = createDataStore<AppStateData>(
      userData,
      data => mobileStorageService.saveUserData(data),
      setUserData
    );
  }
  const updateUserData = (change: (latest: AppStateData) => AppStateData) =>
    storeRef.current!.update(change);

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
        storeRef.current!.replace(loadedUserData);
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

  // Which group the student is in, so calendar events for other groups
  // ("vacation for First Years") are not applied to them.
  const studentCohort = useMemo(
    () => studentCohortFromProfile(activeDataset.profile),
    [activeDataset.profile]
  );

  const getSchedule = (date: string): DailySchedule => {
    const timeForDate = date === effectiveToday ? effectiveTime : '08:00';
    return getScheduleForDate(
      date,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      timeForDate,
      studentCohort
    );
  };

  const todaySchedule = useMemo(() => {
    return getScheduleForDate(
      effectiveToday,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      effectiveTime,
      studentCohort
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveToday, activeDataset, effectiveTime, tick, studentCohort]);

  const tomorrowSchedule = useMemo(() => {
    return getScheduleForDate(
      effectiveTomorrow,
      activeDataset.timetable,
      activeDataset.calendar,
      activeDataset.overrides,
      '08:00',
      studentCohort
    );
  }, [effectiveTomorrow, activeDataset, studentCohort]);

  // Mode operations
  const completeOnboarding = async (initialProfile?: Partial<UserProfile>) => {
    await updateUserData(latest => ({
      ...latest,
      profile: {
        ...latest.profile,
        ...initialProfile,
        createdAt: new Date().toISOString()
      }
    }));
    await mobileStorageService.setHasOnboarded(true);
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

  // CRUD operations — each is a change applied to the latest data
  const newId = (prefix: string, idx?: number) =>
    `${prefix}-${Date.now()}-${idx !== undefined ? `${idx}-` : ''}${Math.random().toString(36).substring(2, 6)}`;

  const saveProfile = async (profileUpdate: Partial<UserProfile>) => {
    await updateUserData(d => ({ ...d, profile: { ...d.profile, ...profileUpdate } }));
  };

  const withClasses = (d: AppStateData, classes: TimetableClass[]): AppStateData => ({
    ...d,
    timetable: { ...d.timetable, classes },
  });
  const withEntries = (d: AppStateData, entries: CalendarEntry[]): AppStateData => ({
    ...d,
    calendar: { ...d.calendar, entries },
  });

  const addTimetableClass = async (c: Omit<TimetableClass, 'id'>) => {
    const newClass: TimetableClass = { ...c, id: newId('cls') };
    await updateUserData(d => withClasses(d, [...d.timetable.classes, newClass]));
  };

  const updateTimetableClass = async (c: TimetableClass) => {
    // Merge, so fields the edit form does not show (slot, notes, elective
    // options) are kept instead of silently dropped.
    await updateUserData(d =>
      withClasses(d, d.timetable.classes.map(item => (item.id === c.id ? { ...item, ...c } : item)))
    );
  };

  const deleteTimetableClass = async (id: string) => {
    await updateUserData(d => withClasses(d, d.timetable.classes.filter(item => item.id !== id)));
  };

  const chooseElective = async (slot: string, courseCode: string) => {
    await updateUserData(d => withClasses(d, applyElectiveChoice(d.timetable.classes, slot, courseCode)));
  };

  const importTimetableClasses = async (
    classes: Omit<TimetableClass, 'id'>[],
    mode: 'replace' | 'append'
  ) => {
    // Append drops classes whose schedule identity (weekday + time range +
    // course code) already exists, so re-importing the same PDF can never
    // double the timetable. Replace keeps the reviewed batch untouched — a
    // full overwrite is an explicit user decision.
    await updateUserData(d => {
      const batch = resolveImportBatch(d.timetable.classes, classes, mode);
      const newClasses: TimetableClass[] = batch.map((c, idx) => ({ ...c, id: newId('cls', idx) }));
      return withClasses(d, mode === 'replace' ? newClasses : [...d.timetable.classes, ...newClasses]);
    });
  };

  const addCalendarEntry = async (entry: Omit<CalendarEntry, 'id'>) => {
    const newEntry: CalendarEntry = { ...entry, id: newId('cal') };
    await updateUserData(d => withEntries(d, [...d.calendar.entries, newEntry]));
  };

  const updateCalendarEntry = async (entry: CalendarEntry) => {
    await updateUserData(d => withEntries(d, d.calendar.entries.map(e => (e.id === entry.id ? entry : e))));
  };

  const deleteCalendarEntry = async (id: string) => {
    await updateUserData(d => withEntries(d, d.calendar.entries.filter(item => item.id !== id)));
  };

  const importCalendarEntries = async (
    entries: Omit<CalendarEntry, 'id'>[],
    mode: 'replace' | 'append',
    teachingPeriod?: TeachingPeriod
  ) => {
    // Append skips entries identical to a stored one (see importConflicts),
    // so importing the same calendar twice can never double it.
    await updateUserData(d => {
      const batch = resolveCalendarImportBatch(d.calendar.entries, entries, mode);
      const newEntries: CalendarEntry[] = batch.map((e, idx) => ({ ...e, id: newId('cal', idx) }));
      return {
        ...d,
        calendar: {
          ...d.calendar,
          entries: mode === 'replace' ? newEntries : [...d.calendar.entries, ...newEntries],
          // A period chosen in the import review wins; otherwise keep the
          // existing one in both modes.
          ...(teachingPeriod ? { teachingPeriod } : {}),
        },
      };
    });
  };

  const addOverride = async (override: Omit<DateOverride, 'id' | 'createdAt'>) => {
    const newOverride: DateOverride = {
      ...override,
      id: newId('ovr'),
      createdAt: new Date().toISOString()
    };
    await updateUserData(d => ({ ...d, overrides: [newOverride, ...d.overrides] }));
  };

  const updateOverride = async (override: DateOverride) => {
    await updateUserData(d => ({
      ...d,
      overrides: d.overrides.map(o => (o.id === override.id ? override : o)),
    }));
  };

  const deleteOverride = async (id: string) => {
    await updateUserData(d => ({ ...d, overrides: d.overrides.filter(o => o.id !== id) }));
  };

  const clearActiveData = async () => {
    await updateUserData(() => ({
      profile: EMPTY_PROFILE,
      timetable: { id: 'usr-tt', name: 'My Schedule', academicTerm: '', classes: [] },
      calendar: { id: 'usr-cal', name: 'My Calendar', entries: [] },
      overrides: []
    }));
  };

  const setTeachingPeriod = async (period: TeachingPeriod | undefined) => {
    await updateUserData(d => {
      const { teachingPeriod: _old, ...rest } = d.calendar;
      return { ...d, calendar: period ? { ...rest, teachingPeriod: period } : rest };
    });
  };

  const exportBackupJson = () => {
    return mobileStorageService.exportBackup(activeDataset);
  };

  const importBackupJson = async (json: string) => {
    const res = mobileStorageService.validateAndParseBackup(json);
    if (!res.success || !res.data) {
      return { success: false, errors: res.errors };
    }
    const restored = res.data;
    await updateUserData(() => restored);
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
        studentCohort,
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
        chooseElective,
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
