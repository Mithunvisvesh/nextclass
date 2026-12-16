import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { GraduationCap, Check } from 'lucide-react-native';
import { useTheme } from '../../theme/theme';
import { useMobileSchedule } from '../../context/MobileScheduleContext';
import { findElectiveSlots } from '../../core/electives';

/**
 * Lets the student pick their course for each elective slot (e.g. PE I).
 * Shown only when the timetable has elective slots. The choice fills every
 * class in that slot and can be changed at any time.
 */
export const ElectivePicker: React.FC = () => {
  const { colors } = useTheme();
  const { timetable, chooseElective } = useMobileSchedule();
  const slots = findElectiveSlots(timetable.classes);
  if (slots.length === 0) return null;

  const pending = slots.filter(s => !s.chosenCode).length;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: pending ? colors.warning : colors.border },
      ]}
    >
      <View style={styles.header}>
        <GraduationCap size={18} color={pending ? colors.warning : colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>
          {pending ? 'Choose your electives' : 'Your electives'}
        </Text>
      </View>
      {pending ? (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Your timetable lists several courses for these slots. Pick yours so Today shows the right
          course, faculty and room.
        </Text>
      ) : null}

      {slots.map(s => (
        <View key={s.slot} style={styles.slot}>
          <Text style={[styles.slotLabel, { color: colors.textSecondary }]}>
            {s.slot} · {s.classIds.length} class{s.classIds.length === 1 ? '' : 'es'} a week
          </Text>
          <View accessibilityRole="radiogroup">
            {s.options.map(o => {
              const selected = s.chosenCode === o.courseCode;
              return (
                <TouchableOpacity
                  key={o.courseCode}
                  onPress={() => chooseElective(s.slot, o.courseCode)}
                  style={[
                    styles.option,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected ? colors.primaryLight : colors.surface,
                    },
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${s.slot}: ${o.courseName}, ${o.courseCode}${o.faculty ? `, ${o.faculty}` : ''}`}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionName, { color: colors.text }]}>{o.courseName}</Text>
                    <Text style={[styles.optionMeta, { color: colors.textSecondary }]}>
                      {[o.courseCode, o.faculty, roomText(o.room, o.roomByDay)].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  {selected ? <Check size={18} color={colors.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
};

function roomText(room: string, roomByDay?: Partial<Record<string, string>>): string {
  const special = Object.entries(roomByDay || {}).map(([d, r]) => `${d.slice(0, 3)} ${r}`);
  const base = room && room !== 'TBD' ? room : 'room not printed';
  return special.length ? `${special.join(', ')}, otherwise ${base}` : base;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  slot: { marginTop: 12 },
  slotLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
    minHeight: 44,
  },
  optionName: { fontSize: 14, fontWeight: '600' },
  optionMeta: { fontSize: 12, marginTop: 2 },
});
