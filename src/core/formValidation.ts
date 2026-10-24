import { isValidIsoDateString, isValidTimeString } from './timeUtils';

/**
 * Pure validation gates shared by the mobile class/change/calendar/simulator
 * forms. Each function returns a map of field key -> user-facing error message;
 * an empty map means the input may be persisted.
 *
 * The schedule data model has no overnight support (a class is a single-day
 * range of minutes since midnight), so end <= start is always rejected.
 */

/**
 * Field key -> user-facing error message; absent or undefined means "no error".
 */
export type FieldErrors = Record<string, string | undefined>;

export const TIME_FORMAT_MESSAGE = 'Use 24-hour HH:mm format (e.g. 08:10).';
export const TIME_ORDER_MESSAGE = 'End time must be later than start time.';

/** Validates an ordered HH:mm pair. Returns errors for startTime/endTime keys. */
export function validateTimePair(startField: string, endField: string, startTimeKey = 'startTime', endTimeKey = 'endTime'): FieldErrors {
  const errors: FieldErrors = {};
  const startValid = isValidTimeString(startField);
  const endValid = isValidTimeString(endField);

  if (!startValid) errors[startTimeKey] = TIME_FORMAT_MESSAGE;
  if (!endValid) errors[endTimeKey] = TIME_FORMAT_MESSAGE;
  if (startValid && endValid) {
    const [sh, sm] = startField.trim().split(':').map(Number);
    const [eh, em] = endField.trim().split(':').map(Number);
    if (eh * 60 + em <= sh * 60 + sm) {
      errors[endTimeKey] = TIME_ORDER_MESSAGE;
    }
  }
  return errors;
}

export interface ClassFormValues {
  courseName: string;
  courseCode: string;
  room: string;
  startTime: string;
  endTime: string;
}

/** Validation gate used by the mobile ClassModal before persisting a class. */
export function validateClassForm(values: ClassFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.courseName.trim()) errors.courseName = 'Course name is required.';
  if (!values.courseCode.trim()) errors.courseCode = 'Course code is required.';
  if (!values.room.trim()) errors.room = 'Room is required.';
  Object.assign(errors, validateTimePair(values.startTime, values.endTime));
  return errors;
}

/**
 * Validation gate for override forms. `kind` selects which fields apply,
 * mirroring the mobile ChangeModal:
 * - time_change / extra: ordered HH:mm pair in overrideData
 * - swap: two distinct class ids
 */
export function validateOverrideTimes(startTime: string, endTime: string): FieldErrors {
  return validateTimePair(startTime, endTime);
}

export function validateSwapSelection(targetClassId: string, swapWithClassId: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!targetClassId) errors.targetClassId = 'Select the first class of the swap.';
  if (!swapWithClassId) errors.swapWithClassId = 'Select the class to swap with.';
  if (targetClassId && swapWithClassId && targetClassId === swapWithClassId) {
    errors.swapWithClassId = 'Select two different classes.';
  }
  return errors;
}

/** Validates an inclusive vacation date range; endDate may be empty (single day). */
export function validateVacationRange(startDate: string, endDate: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!isValidIsoDateString(startDate)) errors.date = 'Use a valid date (YYYY-MM-DD).';
  if (endDate.trim()) {
    if (!isValidIsoDateString(endDate)) {
      errors.endDate = 'Use a valid date (YYYY-MM-DD).';
    } else if (isValidIsoDateString(startDate) && endDate.trim() < startDate.trim()) {
      errors.endDate = 'End date cannot be before the start date.';
    }
  }
  return errors;
}

/** Validation gate for the simulator custom date/time inputs. */
export function validateSimulationInput(dateStr: string, timeStr: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!isValidIsoDateString(dateStr)) errors.simDate = 'Use a valid date (YYYY-MM-DD).';
  if (!isValidTimeString(timeStr)) errors.simTime = TIME_FORMAT_MESSAGE;
  return errors;
}
