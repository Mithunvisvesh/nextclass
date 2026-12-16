/**
 * Holds the student's data outside React render closures.
 *
 * Every change is a function of the *latest* data, and saves run one at a
 * time in the order the changes were made. This prevents two back-to-back
 * changes (e.g. "save profile" then "import timetable" during onboarding)
 * from each starting from the same stale copy, where the second save would
 * silently undo the first.
 */
export interface DataStore<T> {
  get(): T;
  /** Set data without saving (used after loading from storage). */
  replace(data: T): void;
  /** Apply a change to the latest data, show it, and save it. */
  update(change: (latest: T) => T): Promise<T>;
}

export function createDataStore<T>(
  initial: T,
  persist: (data: T) => Promise<void>,
  onChange: (data: T) => void
): DataStore<T> {
  let current = initial;
  let saveQueue: Promise<void> = Promise.resolve();

  return {
    get: () => current,
    replace(data) {
      current = data;
      onChange(current);
    },
    update(change) {
      current = change(current);
      const snapshot = current;
      onChange(snapshot);
      // Chain after the previous save whether it succeeded or failed, so
      // one failed write never blocks later ones.
      const thisSave = saveQueue.catch(() => undefined).then(() => persist(snapshot));
      saveQueue = thisSave;
      return thisSave.then(() => snapshot);
    },
  };
}
