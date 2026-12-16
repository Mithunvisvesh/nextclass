import AsyncStorage from '@react-native-async-storage/async-storage';
import { WeeklyTimetable } from '../types/timetable';
import { AcademicCalendar } from '../types/calendar';
import { DateOverride } from '../types/override';
import { validateTimetable, validateCalendar, validateOverrides } from '../core/validator';

export interface UserProfile {
  name: string;
  institution: string;
  course: string;
  department?: string;
  semester: string;
  section: string;
  academicYear?: string;
  studentId?: string;
  createdAt: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface AppStateData {
  profile: UserProfile;
  timetable: WeeklyTimetable;
  calendar: AcademicCalendar;
  overrides: DateOverride[];
}

export const EMPTY_PROFILE: UserProfile = {
  name: '',
  institution: '',
  course: '',
  department: '',
  semester: '',
  section: '',
  academicYear: '2026–27',
  createdAt: new Date().toISOString()
};

// Keys once used by the removed Demo Mode (nextclass_active_mode and
// nextclass_demo_*) are no longer read or written. Existing copies on a
// device are left alone; they only ever held sample data.
const STORAGE_KEYS = {
  HAS_ONBOARDED: 'nextclass_has_onboarded',
  THEME_PREFERENCE: 'nextclass_theme_preference',
  USER_PROFILE: 'nextclass_user_profile',
  USER_TIMETABLE: 'nextclass_user_timetable',
  USER_CALENDAR: 'nextclass_user_calendar',
  USER_OVERRIDES: 'nextclass_user_overrides',
};

// Universal storage adapter helper (async / sync / in-memory test fallback)
const inMemoryStore = new Map<string, string>();

const storage = {
  async getItem(key: string): Promise<string | null> {
    try {
      if (typeof AsyncStorage !== 'undefined' && AsyncStorage.getItem) {
        const item = await AsyncStorage.getItem(key);
        if (item !== null) return item;
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        const item = window.localStorage.getItem(key);
        if (item !== null) return item;
      }
      return inMemoryStore.get(key) || null;
    } catch {
      return inMemoryStore.get(key) || null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      if (typeof AsyncStorage !== 'undefined' && AsyncStorage.setItem) {
        await AsyncStorage.setItem(key, value);
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
      inMemoryStore.set(key, value);
    } catch {
      inMemoryStore.set(key, value);
    }
  },
  async removeItem(key: string): Promise<void> {
    try {
      if (typeof AsyncStorage !== 'undefined' && AsyncStorage.removeItem) {
        await AsyncStorage.removeItem(key);
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
      inMemoryStore.delete(key);
    } catch {
      inMemoryStore.delete(key);
    }
  }
};

export const mobileStorageService = {
  async getHasOnboarded(): Promise<boolean> {
    const val = await storage.getItem(STORAGE_KEYS.HAS_ONBOARDED);
    return val === 'true';
  },

  async setHasOnboarded(value: boolean): Promise<void> {
    await storage.setItem(STORAGE_KEYS.HAS_ONBOARDED, value ? 'true' : 'false');
  },

  async getThemePreference(): Promise<ThemePreference> {
    const val = await storage.getItem(STORAGE_KEYS.THEME_PREFERENCE);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
    return 'system';
  },

  async setThemePreference(theme: ThemePreference): Promise<void> {
    await storage.setItem(STORAGE_KEYS.THEME_PREFERENCE, theme);
  },

  // --- USER DATA ---
  async loadUserData(): Promise<AppStateData> {
    let profile = EMPTY_PROFILE;
    let timetable: WeeklyTimetable = { id: 'user-timetable', name: 'My Timetable', academicTerm: 'Current Term', classes: [] };
    let calendar: AcademicCalendar = { id: 'user-calendar', name: 'My Calendar', entries: [] };
    let overrides: DateOverride[] = [];

    try {
      const rawProfile = await storage.getItem(STORAGE_KEYS.USER_PROFILE);
      if (rawProfile) profile = JSON.parse(rawProfile);
    } catch {}

    try {
      const rawTimetable = await storage.getItem(STORAGE_KEYS.USER_TIMETABLE);
      if (rawTimetable) {
        const parsed = JSON.parse(rawTimetable);
        // Salvage: load the valid subset even when some records fail
        // validation, so one malformed class never wipes the whole timetable.
        // (Backup import still rejects any error.)
        const v = validateTimetable(parsed);
        if (v.data) timetable = v.data;
      }
    } catch {}

    try {
      const rawCalendar = await storage.getItem(STORAGE_KEYS.USER_CALENDAR);
      if (rawCalendar) {
        const parsed = JSON.parse(rawCalendar);
        const v = validateCalendar(parsed);
        if (v.data) calendar = v.data;
      }
    } catch {}

    try {
      const rawOverrides = await storage.getItem(STORAGE_KEYS.USER_OVERRIDES);
      if (rawOverrides) {
        const parsed = JSON.parse(rawOverrides);
        const v = validateOverrides(parsed);
        if (v.data) overrides = v.data;
      }
    } catch {}

    return { profile, timetable, calendar, overrides };
  },

  async saveUserData(data: AppStateData): Promise<void> {
    await storage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(data.profile));
    await storage.setItem(STORAGE_KEYS.USER_TIMETABLE, JSON.stringify(data.timetable));
    await storage.setItem(STORAGE_KEYS.USER_CALENDAR, JSON.stringify(data.calendar));
    await storage.setItem(STORAGE_KEYS.USER_OVERRIDES, JSON.stringify(data.overrides));
  },

  // --- BACKUP JSON EXPORT / IMPORT ---
  exportBackup(modeData: AppStateData): string {
    const payload = {
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      ...modeData
    };
    return JSON.stringify(payload, null, 2);
  },

  validateAndParseBackup(jsonStr: string): { success: boolean; data?: AppStateData; errors: string[] } {
    try {
      const parsed = JSON.parse(jsonStr);
      const errors: string[] = [];

      const timetableVal = validateTimetable(parsed.timetable);
      if (!timetableVal.isValid) errors.push(...timetableVal.errors);

      const calendarVal = validateCalendar(parsed.calendar);
      if (!calendarVal.isValid) errors.push(...calendarVal.errors);

      const overridesVal = validateOverrides(parsed.overrides || []);
      if (!overridesVal.isValid) errors.push(...overridesVal.errors);

      if (errors.length > 0) {
        return { success: false, errors };
      }

      return {
        success: true,
        data: {
          profile: parsed.profile || EMPTY_PROFILE,
          timetable: timetableVal.data!,
          calendar: calendarVal.data!,
          overrides: overridesVal.data!
        },
        errors: []
      };
    } catch (e: any) {
      return { success: false, errors: [`JSON Parse Error: ${e.message}`] };
    }
  }
};
