import type { MobileTab } from '../context/MobileScheduleContext';

/**
 * Where the Android back button goes. Every tab goes back to Today; on
 * Today it returns null so the system handles it (the app closes), which
 * is what Android users expect from a home screen.
 * Open modals handle back themselves through onRequestClose.
 */
export function tabAfterBackPress(tab: MobileTab): MobileTab | null {
  return tab === 'today' ? null : 'today';
}
