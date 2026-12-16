import { describe, it, expect } from 'vitest';
import { tabAfterBackPress } from '../mobile/backNavigation';

describe('Android back button', () => {
  it('B1: from any other tab, back returns to Today', () => {
    for (const tab of ['tomorrow', 'timetable', 'calendar', 'changes', 'settings'] as const) {
      expect(tabAfterBackPress(tab), tab).toBe('today');
    }
  });

  it('B2: on Today, back is left to the system (leaves the app)', () => {
    expect(tabAfterBackPress('today')).toBeNull();
  });
});
