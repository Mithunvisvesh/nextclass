import { TimetableClass, ElectiveOption } from '../types/timetable';

export interface ElectiveSlot {
  slot: string;
  classIds: string[];
  options: ElectiveOption[];
  /** Course code of the chosen option, if one has been chosen. */
  chosenCode?: string;
}

/** Elective slots in a timetable, in the order they first appear. */
export function findElectiveSlots(classes: TimetableClass[]): ElectiveSlot[] {
  const bySlot = new Map<string, ElectiveSlot>();
  for (const c of classes) {
    if (!c.slot || !c.electiveOptions || c.electiveOptions.length === 0) continue;
    let entry = bySlot.get(c.slot);
    if (!entry) {
      entry = { slot: c.slot, classIds: [], options: c.electiveOptions };
      bySlot.set(c.slot, entry);
    }
    entry.classIds.push(c.id);
  }
  for (const entry of bySlot.values()) {
    const codes = new Set(
      classes.filter(c => entry.classIds.includes(c.id)).map(c => c.courseCode)
    );
    // Chosen only when every class in the slot carries the same option code.
    if (codes.size === 1) {
      const [code] = [...codes];
      if (entry.options.some(o => o.courseCode === code)) entry.chosenCode = code;
    }
  }
  return [...bySlot.values()];
}

/**
 * Fill every class of an elective slot with the chosen course. Day, time,
 * id and the option list are kept, so the choice can be changed later.
 * An unknown slot or course code returns the classes unchanged.
 */
export function applyElectiveChoice(
  classes: TimetableClass[],
  slot: string,
  courseCode: string
): TimetableClass[] {
  const target = classes.find(c => c.slot === slot && c.electiveOptions?.some(o => o.courseCode === courseCode));
  const option = target?.electiveOptions?.find(o => o.courseCode === courseCode);
  if (!option) return classes;

  return classes.map(c => {
    if (c.slot !== slot || !c.electiveOptions) return c;
    const { notes: _placeholderNote, ...rest } = c;
    return {
      ...rest,
      courseCode: option.courseCode,
      courseName: option.courseName,
      faculty: option.faculty,
      room: option.roomByDay?.[c.dayOfWeek] || option.room || 'TBD',
    };
  });
}
