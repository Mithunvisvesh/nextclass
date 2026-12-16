import { describe, it, expect } from 'vitest';
import { createDataStore } from '../core/dataStore';

type Data = { profile: { name: string }; classes: string[] };
const blank: Data = { profile: { name: '' }, classes: [] };

const setup = (opts: { slowFirstSave?: boolean } = {}) => {
  const saved: Data[] = [];
  const shown: Data[] = [];
  let calls = 0;
  const store = createDataStore<Data>(
    blank,
    async d => {
      calls++;
      if (opts.slowFirstSave && calls === 1) await new Promise(r => setTimeout(r, 20));
      saved.push(d);
    },
    d => shown.push(d)
  );
  return { store, saved, shown, lastSaved: () => saved[saved.length - 1] };
};

describe('Data store: back-to-back changes', () => {
  it('S1: onboarding profile survives an import saved right after it', async () => {
    // Mirrors onboarding: save the profile, then import a timetable.
    const { store, lastSaved, shown } = setup();
    await store.update(d => ({ ...d, profile: { name: 'Priya' } }));
    await store.update(d => ({ ...d, classes: ['ML', 'CN'] }));
    expect(lastSaved()).toEqual({ profile: { name: 'Priya' }, classes: ['ML', 'CN'] });
    expect(shown[shown.length - 1]).toEqual(lastSaved());
    expect(store.get()).toEqual(lastSaved());
  });

  it('S2: changes started without waiting still all apply, and saves land in order', async () => {
    const { store, saved, lastSaved } = setup({ slowFirstSave: true });
    await Promise.all([
      store.update(d => ({ ...d, classes: [...d.classes, 'A'] })),
      store.update(d => ({ ...d, classes: [...d.classes, 'B'] })),
    ]);
    expect(lastSaved().classes).toEqual(['A', 'B']);
    expect(saved.map(s => s.classes.length)).toEqual([1, 2]); // the slow first save did not land last
  });

  it('S3: replace() (used when loading from storage) does not save', async () => {
    const { store, saved } = setup();
    store.replace({ profile: { name: 'Loaded' }, classes: ['X'] });
    expect(store.get().profile.name).toBe('Loaded');
    expect(saved).toHaveLength(0);
    await store.update(d => ({ ...d, classes: [...d.classes, 'Y'] }));
    expect(saved[0]).toEqual({ profile: { name: 'Loaded' }, classes: ['X', 'Y'] });
  });

  it('S4: a failed save is reported to the caller and later saves still run', async () => {
    let n = 0;
    const saved: Data[] = [];
    const store = createDataStore<Data>(blank, async d => {
      if (++n === 1) throw new Error('disk full');
      saved.push(d);
    }, () => {});
    await expect(store.update(d => ({ ...d, classes: ['A'] }))).rejects.toThrow('disk full');
    await store.update(d => ({ ...d, classes: [...d.classes, 'B'] }));
    expect(saved[0].classes).toEqual(['A', 'B']);
  });
});
