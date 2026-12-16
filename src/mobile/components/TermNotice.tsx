import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { CalendarOff, GraduationCap } from 'lucide-react-native';
import { useTheme } from '../../theme/theme';
import { DailySchedule } from '../../types/schedule';
import { formatDatePretty } from '../../core/timeUtils';

/**
 * Term-level notices for one day: outside the teaching period (no weekly
 * timetable) and exam days (informational; classes still show).
 * Renders nothing on an ordinary day.
 */
export const TermNotice: React.FC<{ schedule: DailySchedule }> = ({ schedule }) => {
  const { colors } = useTheme();
  const notices: React.ReactNode[] = [];

  if (schedule.isOutsideTeachingPeriod && !schedule.isHoliday && !schedule.isVacation) {
    notices.push(
      <View
        key="term"
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        accessibilityRole="text"
      >
        <CalendarOff size={18} color={colors.textSecondary} />
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.text }]}>Outside the teaching period</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            {describeTeachingGap(schedule.teachingPeriodNote)}
            {schedule.hasClasses ? ' Only extra classes you added are shown.' : ''}
          </Text>
        </View>
      </View>
    );
  }

  if (schedule.examTitle) {
    notices.push(
      <View
        key="exam"
        style={[styles.card, { backgroundColor: colors.warningLight, borderColor: colors.warning }]}
        accessibilityRole="text"
      >
        <GraduationCap size={18} color={colors.warning} />
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.text }]}>Exam day</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{schedule.examTitle}</Text>
        </View>
      </View>
    );
  }

  return notices.length ? <View style={styles.wrap}>{notices}</View> : null;
};

/** "Classes ended on 2026-11-13" → "Classes ended on Friday, Nov 13, 2026." */
export function describeTeachingGap(note?: string): string {
  if (!note) return '';
  const m = note.match(/^(.*\bon) (\d{4}-\d{2}-\d{2})$/);
  return m ? `${m[1]} ${formatDatePretty(m[2])}.` : note;
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginBottom: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  body: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 2 },
});
