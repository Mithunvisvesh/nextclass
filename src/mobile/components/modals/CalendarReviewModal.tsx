import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  SafeAreaView,
  TextInput,
} from 'react-native';
import { FrameModal } from '../common/FrameModal';
import { useTheme } from '../../../theme/theme';
import { CalendarEntry, CalendarEntryType, TeachingPeriod } from '../../../types/calendar';
import { ParsedCalendarResult, suggestTeachingPeriod } from '../../../services/pdf/calendarParser';
import { isValidIsoDateString } from '../../../core/timeUtils';
import { StudentCohort, entryAppliesToStudent } from '../../../core/cohort';
import {
  Check,
  X,
  Trash2,
  Calendar,
  Sparkles,
  PartyPopper,
  BookOpen,
  Sun,
  AlertTriangle,
} from 'lucide-react-native';
import { formatDatePretty } from '../../../core/timeUtils';

interface CalendarReviewModalProps {
  visible: boolean;
  parsedResult: ParsedCalendarResult | null;
  onClose: () => void;
  onConfirm: (
    entries: Omit<CalendarEntry, 'id'>[],
    mode: 'replace' | 'append',
    teachingPeriod?: TeachingPeriod
  ) => Promise<void>;
  hasExistingEntries: boolean;
  /** The student's group, to pick their own first/last day of classes when
   *  the calendar lists one per group. */
  student?: StudentCohort | null;
}

export const CalendarReviewModal: React.FC<CalendarReviewModalProps> = ({
  visible,
  parsedResult,
  onClose,
  onConfirm,
  hasExistingEntries,
  student,
}) => {
  const { colors } = useTheme();

  const [entries, setEntries] = useState<Omit<CalendarEntry, 'id'>[]>(
    parsedResult?.entries || []
  );
  // Optional end dates typed for vacation / exam rows, aligned with `entries`.
  const [endDrafts, setEndDrafts] = useState<string[]>([]);
  // Teaching period picked from the detected first/last teaching days.
  const [termStart, setTermStart] = useState<string | undefined>(undefined);
  const [termEnd, setTermEnd] = useState<string | undefined>(undefined);
  const [saveModePrompt, setSaveModePrompt] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  React.useEffect(() => {
    if (parsedResult) {
      setEntries(parsedResult.entries);
      setEndDrafts(parsedResult.entries.map(e => e.endDate || ''));
      // Pre-select only when the calendar is unambiguous for this student:
      // "Last Instruction Day for UG-S1" is ignored for a 5th-semester student.
      const s = suggestTeachingPeriod(
        parsedResult.entries.filter(e => entryAppliesToStudent(e, student))
      );
      setTermStart(s.startCandidates.length === 1 ? s.startCandidates[0].date : undefined);
      setTermEnd(s.endCandidates.length === 1 ? s.endCandidates[0].date : undefined);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedResult]);

  if (!parsedResult) return null;

  const suggestions = suggestTeachingPeriod(entries);
  const termValid = !!termStart && !!termEnd && termStart <= termEnd;
  const canHaveEnd = (type: CalendarEntryType) => type === 'vacation' || type === 'exam';
  const endDraftError = (idx: number): string | null => {
    const draft = (endDrafts[idx] || '').trim();
    if (!draft) return null;
    if (!isValidIsoDateString(draft)) return 'Use YYYY-MM-DD.';
    if (draft < entries[idx].date) return 'Cannot be before the start date.';
    return null;
  };

  const handleDeleteItem = (index: number) => {
    setEntries(prev => prev.filter((_, i) => i !== index));
    setEndDrafts(prev => prev.filter((_, i) => i !== index));
  };

  /** Entries with typed end dates applied as inclusive ranges. */
  const entriesWithRanges = (): Omit<CalendarEntry, 'id'>[] =>
    entries.map((e, idx) => {
      const draft = (endDrafts[idx] || '').trim();
      if (!canHaveEnd(e.type)) return e;
      if (!draft || draft === e.date) {
        const { startDate: _s, endDate: _e, ...single } = e;
        return single;
      }
      return { ...e, startDate: e.date, endDate: draft };
    });

  const handleConfirmPress = () => {
    if (entries.length === 0) {
      Alert.alert('No Events', 'No calendar events to save.');
      return;
    }
    if (entries.some((_, idx) => endDraftError(idx))) {
      Alert.alert('Check end dates', 'Fix the highlighted end dates, or clear them for single-day events.');
      return;
    }
    if (termStart && termEnd && termStart > termEnd) {
      Alert.alert('Check teaching period', 'The first day of classes must be on or before the last day.');
      return;
    }

    if (hasExistingEntries) {
      setSaveModePrompt(true);
    } else {
      executeSave('replace');
    }
  };

  const executeSave = async (mode: 'replace' | 'append') => {
    setIsSaving(true);
    try {
      await onConfirm(
        entriesWithRanges(),
        mode,
        termValid ? { start: termStart!, end: termEnd! } : undefined
      );
      setSaveModePrompt(false);
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save calendar.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderTypeBadge = (type: CalendarEntryType, sourceDay?: string) => {
    switch (type) {
      case 'special_timetable':
        return (
          <View style={[styles.badge, { backgroundColor: colors.tones.amber.bg }]}>
            <Sparkles size={12} color={colors.tones.amber.accent} />
            <Text style={[styles.badgeText, { color: colors.tones.amber.text }]}>
              {sourceDay ? `${sourceDay} Timetable` : 'Special Timetable'}
            </Text>
          </View>
        );
      case 'holiday':
        return (
          <View style={[styles.badge, { backgroundColor: colors.tones.green.bg }]}>
            <PartyPopper size={12} color={colors.tones.green.accent} />
            <Text style={[styles.badgeText, { color: colors.tones.green.text }]}>Holiday</Text>
          </View>
        );
      case 'exam':
        return (
          <View style={[styles.badge, { backgroundColor: colors.tones.red.bg }]}>
            <BookOpen size={12} color={colors.tones.red.accent} />
            <Text style={[styles.badgeText, { color: colors.tones.red.text }]}>Exam</Text>
          </View>
        );
      case 'vacation':
        return (
          <View style={[styles.badge, { backgroundColor: colors.tones.indigo.bg }]}>
            <Sun size={12} color={colors.tones.indigo.accent} />
            <Text style={[styles.badgeText, { color: colors.tones.indigo.text }]}>Vacation</Text>
          </View>
        );
      default:
        return (
          <View style={[styles.badge, { backgroundColor: colors.surfaceVariant }]}>
            <Calendar size={12} color={colors.textSecondary} />
            <Text style={[styles.badgeText, { color: colors.textSecondary }]}>Event</Text>
          </View>
        );
    }
  };

  return (
    <FrameModal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Review Academic Calendar</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Extracted {entries.length} events from PDF
            </Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close without saving" onPress={onClose} style={styles.closeBtn}>
            <X size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Info Banner */}
        <View style={[styles.banner, { backgroundColor: colors.surfaceVariant }]}>
          <Text style={[styles.bannerText, { color: colors.textSecondary }]}>
            Review the extracted dates and events. Special timetable mappings (e.g. Friday Timetable for all)
            and official holidays are categorized below.
          </Text>
        </View>

        {/* Entries List */}
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {/* Teaching period suggestion */}
          {(suggestions.startCandidates.length > 0 || suggestions.endCandidates.length > 0) && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
              <Text style={[styles.entryTitle, { color: colors.text }]}>Teaching period</Text>
              <Text style={[styles.termHint, { color: colors.textSecondary }]}>
                Outside these dates the weekly timetable is not shown. Pick the rows for your batch; tap again to skip.
              </Text>
              {[
                { label: 'First day of classes', list: suggestions.startCandidates, value: termStart, set: setTermStart },
                { label: 'Last day of classes', list: suggestions.endCandidates, value: termEnd, set: setTermEnd },
              ].map(group => (
                <View key={group.label} style={{ marginTop: 10 }}>
                  <Text style={[styles.termLabel, { color: colors.textSecondary }]}>{group.label}</Text>
                  {group.list.length === 0 ? (
                    <Text style={[styles.termHint, { color: colors.textTertiary }]}>
                      Not found in this PDF — you can set it later in the Calendar tab.
                    </Text>
                  ) : (
                    group.list.map(c => {
                      const selected = group.value === c.date;
                      return (
                        <TouchableOpacity
                          key={`${c.date}-${c.title}`}
                          onPress={() => group.set(selected ? undefined : c.date)}
                          style={[
                            styles.termChoice,
                            {
                              borderColor: selected ? colors.primary : colors.border,
                              backgroundColor: selected ? colors.primaryLight : colors.surface,
                            },
                          ]}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.termChoiceDate, { color: colors.text }]}>{formatDatePretty(c.date)}</Text>
                          <Text style={[styles.termChoiceTitle, { color: colors.textSecondary }]} numberOfLines={2}>
                            {c.title}
                          </Text>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </View>
              ))}
            </View>
          )}

          {entries.map((item, idx) => (
            <View
              key={`${item.date}-${idx}`}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.cardHeader}>
                <View style={styles.dateWrap}>
                  <Text style={[styles.dateText, { color: colors.text }]}>
                    {formatDatePretty(item.date)}
                  </Text>
                  <Text style={[styles.rawDate, { color: colors.textTertiary }]}>{item.date}</Text>
                </View>

                {renderTypeBadge(item.type, item.timetableSourceDay)}

                <TouchableOpacity
                  onPress={() => handleDeleteItem(idx)}
                  style={styles.deleteBtn}
                  accessibilityLabel="Delete event"
                >
                  <Trash2 size={16} color={colors.danger} />
                </TouchableOpacity>
              </View>

              <Text style={[styles.entryTitle, { color: colors.text }]}>{item.title}</Text>

              {canHaveEnd(item.type) ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={[styles.termLabel, { color: colors.textSecondary }]}>
                    Ends on (optional, YYYY-MM-DD)
                  </Text>
                  <TextInput
                    value={endDrafts[idx] || ''}
                    onChangeText={v => setEndDrafts(prev => prev.map((d, i) => (i === idx ? v : d)))}
                    placeholder={item.type === 'vacation' ? 'e.g. 2027-01-03' : 'single day'}
                    placeholderTextColor={colors.textTertiary}
                    autoCapitalize="none"
                    style={[
                      styles.endInput,
                      {
                        color: colors.text,
                        backgroundColor: colors.surfaceVariant,
                        borderColor: endDraftError(idx) ? colors.danger : colors.border,
                      },
                    ]}
                  />
                  {endDraftError(idx) ? (
                    <Text style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>{endDraftError(idx)}</Text>
                  ) : null}
                </View>
              ) : null}

              {item.timetableSourceDay ? (
                <View style={[styles.specialNotice, { backgroundColor: colors.warningLight }]}>
                  <Sparkles size={12} color={colors.tones.amber.accent} />
                  <Text style={[styles.specialNoticeText, { color: colors.warningText }]}>
                    Schedule Engine will run {item.timetableSourceDay} classes on this day
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>

        {/* Footer */}
        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
          <TouchableOpacity
            style={[styles.cancelBtn, { borderColor: colors.border }]}
            onPress={onClose}
          >
            <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>Cancel</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.confirmBtn, { backgroundColor: colors.primary }]}
            onPress={handleConfirmPress}
            disabled={isSaving}
          >
            <Check size={18} color="#FFFFFF" />
            <Text style={styles.confirmBtnText}>Confirm & Save ({entries.length})</Text>
          </TouchableOpacity>
        </View>

        {/* Data Safety Modal */}
        <FrameModal visible={saveModePrompt} transparent animationType="fade" onRequestClose={() => setSaveModePrompt(false)}>
          <View style={styles.promptOverlay}>
            <View style={[styles.promptCard, { backgroundColor: colors.surface }]}>
              <View style={styles.promptHeader}>
                <AlertTriangle size={24} color={colors.warning} />
                <Text style={[styles.promptTitle, { color: colors.text }]}>Save Academic Calendar</Text>
              </View>
              <Text style={[styles.promptDesc, { color: colors.textSecondary }]}>
                You already have calendar events saved. How would you like to import these {entries.length} events?
              </Text>

              <TouchableOpacity
                style={[styles.promptActionBtn, { backgroundColor: colors.primary }]}
                onPress={() => executeSave('replace')}
                disabled={isSaving}
              >
                <Text style={styles.promptActionText}>Replace Existing Calendar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.promptActionBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => executeSave('append')}
                disabled={isSaving}
              >
                <Text style={[styles.promptActionText, { color: colors.text }]}>
                  Add / Merge Into Existing
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.promptCancelBtn, { borderColor: colors.border }]}
                onPress={() => setSaveModePrompt(false)}
              >
                <Text style={[styles.promptCancelText, { color: colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </FrameModal>
      </SafeAreaView>
    </FrameModal>
  );
};

const styles = StyleSheet.create({
  termHint: { fontSize: 12, lineHeight: 16, marginTop: 4 },
  termLabel: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  termChoice: { borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 6, minHeight: 44 },
  termChoiceDate: { fontSize: 13, fontWeight: '700' },
  termChoiceTitle: { fontSize: 12, marginTop: 2 },
  endInput: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13 },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  banner: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bannerText: {
    fontSize: 12,
    lineHeight: 16,
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  dateWrap: {
    flex: 1,
  },
  dateText: {
    fontSize: 14,
    fontWeight: '700',
  },
  rawDate: {
    fontSize: 11,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginRight: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  deleteBtn: {
    padding: 4,
  },
  entryTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  specialNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  specialNoticeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  promptOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  promptCard: {
    borderRadius: 16,
    padding: 20,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 6,
  },
  promptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  promptTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  promptDesc: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  promptActionBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },
  promptActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  promptCancelBtn: {
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    marginTop: 4,
  },
  promptCancelText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
