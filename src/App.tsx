import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MobileScheduleProvider } from './context/MobileScheduleContext';
import { MobileApp } from './mobile/MobileApp';

/**
 * Web build of the app: the same React Native app as on Android, shown in a
 * phone frame on wide screens and full screen on phones.
 *
 * (An older, separate "Desktop View" used to live here. It kept its own data,
 * so a student's timetable never appeared in it, and it was removed.)
 */
export const App: React.FC = () => (
  <div className="relative min-h-screen bg-slate-950 flex flex-col">
    {/* Brand bar, wide screens only: on a phone the app fills the screen. */}
    <div className="hidden sm:flex bg-slate-900/90 backdrop-blur border-b border-slate-800 text-xs px-4 py-2.5 items-center z-50 text-slate-300">
      <a href="../" className="font-extrabold tracking-tight text-white flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
        NextClass
      </a>
    </div>

    <div className="flex-1 flex flex-col">
      <SafeAreaProvider style={{ flex: 1 }}>
        <MobileScheduleProvider>
          <div className="flex-1 flex items-center justify-center p-0 sm:p-6 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
            <div
              id="nc-modal-host"
              className="w-full sm:max-w-[430px] h-[100dvh] sm:h-[880px] sm:max-h-[92vh] sm:rounded-[36px] sm:border-[5px] sm:border-slate-800 shadow-2xl overflow-hidden flex flex-col bg-slate-50 relative"
            >
              <MobileApp />
            </div>
          </div>
        </MobileScheduleProvider>
      </SafeAreaProvider>
    </div>
  </div>
);

export default App;
