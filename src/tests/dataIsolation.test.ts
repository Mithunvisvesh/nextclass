import { describe, it, expect, beforeEach } from 'vitest';
import {
  mobileStorageService,
  UserProfile,
  AppStateData,
  EMPTY_PROFILE,
} from '../storage/mobileStorage';
import { TimetableClass } from '../types/timetable';
import { CalendarEntry } from '../types/calendar';

describe('User data persistence (no demo data)', () => {
  beforeEach(async () => {
    // Clear storage for clean test slate
    await mobileStorageService.saveUserData({
      profile: EMPTY_PROFILE,
      timetable: { id: 'usr-tt', name: 'My Schedule', academicTerm: 'Fall 2026', classes: [] },
      calendar: { id: 'usr-cal', name: 'My Calendar', entries: [] },
      overrides: [],
    });
    await mobileStorageService.setHasOnboarded(false);
  });

  it('verifies fresh install starts unconfigured without demo data', async () => {
    const hasOnboarded = await mobileStorageService.getHasOnboarded();
    const userData = await mobileStorageService.loadUserData();

    expect(hasOnboarded).toBe(false);
    expect(userData.profile.name).toBe('');
    expect(userData.timetable.classes.length).toBe(0);
    expect(userData.calendar.entries.length).toBe(0);
    expect(userData.overrides.length).toBe(0);
  });

  it('saves and reloads the student\'s own data unchanged', async () => {
    // Step 1: Create a local user profile
    const customProfile: UserProfile = {
      name: 'Priya Sharma',
      institution: 'Amrita School of Computing',
      course: 'B.Tech AI & Data Science',
      department: 'Artificial Intelligence',
      semester: '5',
      section: 'A',
      createdAt: new Date().toISOString(),
    };

    // Step 2: Add a custom user timetable
    const customClass: TimetableClass = {
      id: 'custom-mon-1',
      courseCode: '23AID301',
      courseName: 'Deep Reinforcement Learning',
      faculty: 'Dr. K. Raman',
      dayOfWeek: 'Monday',
      startTime: '08:10',
      endTime: '09:00',
      room: 'B201',
      type: 'lecture',
      slot: 'A',
    };

    // Step 3: Add a custom user calendar entry
    const customCalendarEntry: CalendarEntry = {
      id: 'custom-event-1',
      date: '2026-09-25',
      title: 'Department AI Symposium',
      type: 'other',
      description: 'Annual technical paper presentation',
    };

    const userState: AppStateData = {
      profile: customProfile,
      timetable: {
        id: 'usr-tt-1',
        name: "Priya's Autumn Routine",
        academicTerm: 'Odd 2026-27',
        classes: [customClass],
      },
      calendar: {
        id: 'usr-cal-1',
        name: 'Personal Academic Calendar',
        entries: [customCalendarEntry],
      },
      overrides: [],
    };

    await mobileStorageService.saveUserData(userState);
    await mobileStorageService.setHasOnboarded(true);

    // Verify user data is safely persisted
    let loadedUser = await mobileStorageService.loadUserData();
    expect(loadedUser.profile.name).toBe('Priya Sharma');
    expect(loadedUser.timetable.classes.length).toBe(1);
    expect(loadedUser.timetable.classes[0].courseCode).toBe('23AID301');
    expect(loadedUser.calendar.entries.length).toBe(1);
    expect(loadedUser.calendar.entries[0].title).toBe('Department AI Symposium');

    // Reload again (as on the next launch) and confirm nothing changed
    loadedUser = await mobileStorageService.loadUserData();
    expect(loadedUser.profile.name).toBe('Priya Sharma');
    expect(loadedUser.profile.course).toBe('B.Tech AI & Data Science');
    expect(loadedUser.timetable.classes.length).toBe(1);
    expect(loadedUser.timetable.classes[0].id).toBe('custom-mon-1');
    expect(loadedUser.timetable.classes[0].courseCode).toBe('23AID301');
    expect(loadedUser.timetable.classes[0].room).toBe('B201');
    expect(loadedUser.calendar.entries.length).toBe(1);
    expect(loadedUser.calendar.entries[0].id).toBe('custom-event-1');
    expect(loadedUser.calendar.entries[0].title).toBe('Department AI Symposium');
  });

  it('no longer offers any demo/sample data source', () => {
    const api = mobileStorageService as unknown as Record<string, unknown>;
    for (const name of ['loadDemoData', 'saveDemoData', 'resetDemoData', 'resetDemoDataToDefaults', 'getActiveMode', 'setActiveMode']) {
      expect(api[name], name).toBeUndefined();
    }
  });
});
