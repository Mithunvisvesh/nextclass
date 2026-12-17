import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { GraduationCap } from 'lucide-react-native';
import { useMobileSchedule } from '../../context/MobileScheduleContext';
import { useTheme } from '../../theme/theme';
import { calendarNamesGroups, semesterNotInCalendar } from '../../core/cohort';
import { SEMESTER_OPTIONS } from '../profileOptions';

/**
 * Asks for the student's semester when it matters, one tap to save:
 * - the calendar has events for some groups only ("vacation for First
 *   Years") and the profile has no semester, so those can't be applied;
 * - the profile's semester is not one the calendar is written for (Semester 6
 *   with an odd-semester calendar), so its term dates aren't the student's.
 * Renders nothing otherwise.
 */
export const SemesterPrompt: React.FC = () => {
  const { calendar, studentCohort, saveProfile } = useMobileSchedule();
  const { colors } = useTheme();

  const covered = semesterNotInCalendar(calendar.entries, studentCohort);
  if (covered) {
    const list = covered.join(', ');
    return (
      <View style={[styles.card, { backgroundColor: colors.tones.amber.bg, borderColor: colors.tones.amber.border }]}>
        <View style={styles.titleRow}>
          <GraduationCap size={18} color={colors.tones.amber.accent} />
          <Text style={[styles.title, { color: colors.tones.amber.text }]}>
            This calendar isn't for Semester {studentCohort.semester}
          </Text>
        </View>
        <Text style={[styles.body, { color: colors.tones.amber.text }]}>
          It's written for semesters {list}, so its term dates aren't yours and your classes may show on the
          wrong days. Pick your semester if it's one of these, or import the calendar for your term.
        </Text>
        <View style={styles.chips}>
          {covered.map(n => (
            <TouchableOpacity
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Semester ${n}`}
              style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.tones.amber.border }]}
              onPress={() => saveProfile({ semester: `Semester ${n}` })}
            >
              <Text style={[styles.chipText, { color: colors.text }]}>{n}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }

  if (studentCohort.semester !== null) return null;
  if (!calendarNamesGroups(calendar.entries)) return null;

  return (
    <View style={[styles.card, { backgroundColor: colors.tones.amber.bg, borderColor: colors.tones.amber.border }]}>
      <View style={styles.titleRow}>
        <GraduationCap size={18} color={colors.tones.amber.accent} />
        <Text style={[styles.title, { color: colors.tones.amber.text }]}>Which semester are you in?</Text>
      </View>
      <Text style={[styles.body, { color: colors.tones.amber.text }]}>
        Your calendar has events for some groups only, like a vacation for first years. Until you pick
        your semester, those events don't change your classes.
      </Text>
      <View style={styles.chips}>
        {SEMESTER_OPTIONS.map(o => (
          <TouchableOpacity
            key={o.value}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            style={[styles.chip, { backgroundColor: colors.surface, borderColor: colors.tones.amber.border }]}
            onPress={() => saveProfile({ semester: o.value })}
          >
            <Text style={[styles.chipText, { color: colors.text }]}>{o.value.replace('Semester ', '')}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 8,
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  body: {
    fontSize: 12,
    lineHeight: 17,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  chip: {
    minWidth: 40,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
