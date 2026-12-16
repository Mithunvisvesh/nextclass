import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { BookOpenCheck } from 'lucide-react-native';
import { useTheme } from '../../theme/theme';
import { useMobileSchedule } from '../../context/MobileScheduleContext';
import { FieldErrors, validateVacationRange } from '../../core/formValidation';
import { formatDateShort } from '../../core/timeUtils';
import { effectiveTeachingPeriod } from '../../core/term';

/**
 * Shows and edits the calendar's teaching period (first and last day of
 * classes). Outside it, Today / Tomorrow / Calendar show no weekly classes.
 */
export const TeachingPeriodCard: React.FC = () => {
  const { colors } = useTheme();
  const { calendar, setTeachingPeriod, studentCohort } = useMobileSchedule();
  // The period the student set, otherwise their group's dates from the calendar.
  const effective = effectiveTeachingPeriod(calendar, studentCohort);
  const period = effective?.period;
  const fromCalendar = effective?.source === 'calendar';

  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});

  const beginEdit = () => {
    setStart(period?.start || '');
    setEnd(period?.end || '');
    setErrors({});
    setEditing(true);
  };

  const save = async () => {
    const e = validateVacationRange(start.trim(), end.trim());
    if (!end.trim()) e.endDate = 'Enter the last day of classes (YYYY-MM-DD).';
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    await setTeachingPeriod({ start: start.trim(), end: end.trim() });
    setEditing(false);
  };

  const clear = () => {
    Alert.alert(
      'Remove teaching period?',
      'The weekly timetable will be shown on every date again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await setTeachingPeriod(undefined);
            setEditing(false);
          },
        },
      ]
    );
  };

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.surfaceVariant, borderColor: colors.border, color: colors.text },
  ];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.row}>
        <BookOpenCheck size={18} color={colors.primary} />
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.text }]}>Teaching period</Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            {period
              ? `${formatDateShort(period.start)} – ${formatDateShort(period.end)}, ${period.end.slice(0, 4)}`
              : 'Not set — classes show on every date'}
            {fromCalendar ? ' · from your calendar' : ''}
          </Text>
        </View>
        {!editing && (
          <TouchableOpacity
            onPress={beginEdit}
            style={styles.linkBtn}
            accessibilityRole="button"
            accessibilityLabel={period ? 'Edit teaching period' : 'Set teaching period'}
          >
            <Text style={[styles.link, { color: colors.primary }]}>{period ? 'Edit' : 'Set'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {editing && (
        <View style={styles.form}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>First day of classes (YYYY-MM-DD)</Text>
          <TextInput
            style={inputStyle}
            value={start}
            onChangeText={v => { setStart(v); setErrors({}); }}
            placeholder="2026-07-08"
            placeholderTextColor={colors.textTertiary}
            autoCapitalize="none"
          />
          {errors.date ? <Text style={[styles.error, { color: colors.danger }]}>{errors.date}</Text> : null}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Last day of classes (YYYY-MM-DD)</Text>
          <TextInput
            style={inputStyle}
            value={end}
            onChangeText={v => { setEnd(v); setErrors({}); }}
            placeholder="2026-11-13"
            placeholderTextColor={colors.textTertiary}
            autoCapitalize="none"
          />
          {errors.endDate ? <Text style={[styles.error, { color: colors.danger }]}>{errors.endDate}</Text> : null}

          <View style={styles.actions}>
            {period && !fromCalendar ? (
              <TouchableOpacity onPress={clear} style={styles.secondaryBtn} accessibilityRole="button">
                <Text style={[styles.link, { color: colors.danger }]}>Remove</Text>
              </TouchableOpacity>
            ) : null}
            <View style={{ flex: 1 }} />
            <TouchableOpacity onPress={() => setEditing(false)} style={styles.secondaryBtn} accessibilityRole="button">
              <Text style={[styles.link, { color: colors.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={save}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  body: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 2 },
  linkBtn: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '700' },
  form: { marginTop: 10 },
  label: { fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  error: { fontSize: 12, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  secondaryBtn: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  primaryBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 10, justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
