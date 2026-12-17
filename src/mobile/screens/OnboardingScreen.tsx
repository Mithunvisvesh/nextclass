import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useMobileSchedule } from '../../context/MobileScheduleContext';
import { useTheme } from '../../theme/theme';
import {
  Calendar,
  User,
  ShieldCheck,
  FileText,
  CalendarCheck,
  Edit3,
  ArrowRight,
} from 'lucide-react-native';
import { DropdownSelect, DropdownOption } from '../components/common/DropdownSelect';
import { pickAndParseTimetable, pickAndParseCalendar } from '../../services/pdf/fileImportService';
import { TimetableReviewModal } from '../components/modals/TimetableReviewModal';
import {
  DEPARTMENT_OPTIONS,
  SEMESTER_OPTIONS,
  SECTION_OPTIONS,
  academicYearOptions,
  semesterTermMismatch,
  } from '../profileOptions';
import { CalendarReviewModal } from '../components/modals/CalendarReviewModal';
import { ParsedTimetableResult } from '../../services/pdf/timetableParser';
import { ParsedCalendarResult } from '../../services/pdf/calendarParser';

export const OnboardingScreen: React.FC = () => {
  const {
    completeOnboarding,
    importTimetableClasses,
    importCalendarEntries,
  } = useMobileSchedule();
  const { colors } = useTheme();

  const [name, setName] = useState('');
  // Empty until the student picks: no college's values are assumed.
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [academicYear, setAcademicYear] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isParsing, setIsParsing] = useState(false);

  // Review Modals
  const [timetableResult, setTimetableResult] = useState<ParsedTimetableResult | null>(null);
  const [showTimetableReview, setShowTimetableReview] = useState(false);

  const [calendarResult, setCalendarResult] = useState<ParsedCalendarResult | null>(null);
  const [showCalendarReview, setShowCalendarReview] = useState(false);

  const getProfilePayload = () => ({
    name: name.trim() || 'Student',
    course: department,
    department,
    semester,
    section,
    academicYear,
  });

  // Action 1: Import Timetable PDF
  const handleImportTimetable = async () => {
    setIsParsing(true);
    try {
      const res = await pickAndParseTimetable();
      if (!res.success) {
        if (!res.isCancelled) {
          Alert.alert('PDF Import Error', res.error);
        }
        return;
      }
      setTimetableResult(res.result);
      setShowTimetableReview(true);
    } finally {
      setIsParsing(false);
    }
  };

  // Action 2: Import Calendar PDF
  const handleImportCalendar = async () => {
    setIsParsing(true);
    try {
      const res = await pickAndParseCalendar();
      if (!res.success) {
        if (!res.isCancelled) {
          Alert.alert('PDF Import Error', res.error);
        }
        return;
      }
      setCalendarResult(res.result);
      setShowCalendarReview(true);
    } finally {
      setIsParsing(false);
    }
  };

  // Action 3: Enter Manually
  const handleEnterManually = async () => {
    setIsSubmitting(true);
    try {
      await completeOnboarding(getProfilePayload());
    } finally {
      setIsSubmitting(false);
    }
  };

  // "padding" on Android too: it pads only by the part of the keyboard that
  // overlaps, so it adds nothing when Android has already made room.
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Brand Header */}
        <View style={styles.header}>
          <View style={[styles.iconBadge, { backgroundColor: colors.primary }]}>
            <Calendar size={32} color="#FFFFFF" />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>NextClass</Text>
          <Text style={[styles.subtitle, { color: colors.primary }]}>Know what's next.</Text>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Academic timetable and calendar assistant. Understand what class is happening today, what comes next, and modified calendar days.
          </Text>
        </View>

        {/* Local Profile Card */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <User size={18} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Local Student Profile</Text>
          </View>

          <View style={[styles.privacyPill, { backgroundColor: colors.surfaceVariant }]}>
            <ShieldCheck size={14} color={colors.primary} />
            <Text style={[styles.privacyText, { color: colors.textSecondary }]}>
              Stored 100% locally on this device • No login or cloud server required
            </Text>
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Your Name</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceVariant,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              placeholder="e.g. Alex"
              placeholderTextColor={colors.textTertiary}
              value={name}
              onChangeText={setName}
            />
          </View>

          <DropdownSelect
            label="Department"
            value={department}
            placeholder="Select Department"
            options={DEPARTMENT_OPTIONS}
            onSelect={setDepartment}
          />

          <View style={styles.row}>
            <View style={[styles.inputGroup, { flex: 1, marginRight: 8 }]}>
              <DropdownSelect
                label="Semester"
                value={semester}
                placeholder="Select Semester"
                options={SEMESTER_OPTIONS}
                onSelect={setSemester}
              />
            </View>
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <DropdownSelect
                label="Section"
                value={section}
                placeholder="Select Section"
                options={SECTION_OPTIONS}
                onSelect={setSection}
              />
            </View>
          </View>

          <DropdownSelect
            label="Academic Year"
            value={academicYear}
            placeholder="Select Academic Year"
            options={academicYearOptions()}
            onSelect={setAcademicYear}
          />
          {semesterTermMismatch(semester, academicYear) && (
            <Text style={{ color: colors.warning, fontSize: 12, marginTop: 6 }}>
              {semesterTermMismatch(semester, academicYear)}
            </Text>
          )}
        </View>

        {/* Set Up Your Schedule Card (3 Clear Choices) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.setupHeading, { color: colors.text }]}>Set Up Your Schedule</Text>
          <Text style={[styles.setupSubtext, { color: colors.textSecondary }]}>
            Choose how you'd like to initialize your academic timetable and calendar:
          </Text>

          {isParsing && (
            <View style={styles.parsingIndicator}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={[styles.parsingText, { color: colors.primary }]}>
                Parsing PDF locally on device...
              </Text>
            </View>
          )}

          {/* Option 1: Import Timetable PDF */}
          <TouchableOpacity
            style={[styles.setupOptionBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}
            onPress={handleImportTimetable}
            disabled={isParsing || isSubmitting}
            activeOpacity={0.7}
          >
            <View style={[styles.optionIconWrap, { backgroundColor: colors.primaryLight }]}>
              <FileText size={20} color={colors.primary} />
            </View>
            <View style={styles.optionContent}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Import Timetable PDF</Text>
              <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>
                Select university timetable PDF and extract classes automatically
              </Text>
            </View>
            <ArrowRight size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          {/* Option 2: Import Academic Calendar PDF */}
          <TouchableOpacity
            style={[styles.setupOptionBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}
            onPress={handleImportCalendar}
            disabled={isParsing || isSubmitting}
            activeOpacity={0.7}
          >
            <View style={[styles.optionIconWrap, { backgroundColor: colors.successLight }]}>
              <CalendarCheck size={20} color={colors.success} />
            </View>
            <View style={styles.optionContent}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Import Academic Calendar PDF</Text>
              <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>
                Extract holidays, exams, and special timetable mappings
              </Text>
            </View>
            <ArrowRight size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          {/* Option 3: Enter Manually */}
          <TouchableOpacity
            style={[styles.setupOptionBtn, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}
            onPress={handleEnterManually}
            disabled={isParsing || isSubmitting}
            activeOpacity={0.7}
          >
            <View style={[styles.optionIconWrap, { backgroundColor: colors.surfaceVariant }]}>
              <Edit3 size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.optionContent}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Enter Manually</Text>
              <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>
                Start blank and configure your weekly timetable and calendar directly
              </Text>
            </View>
            <ArrowRight size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>

      </ScrollView>

      {/* Timetable Review Modal */}
      <TimetableReviewModal
        visible={showTimetableReview}
        parsedResult={timetableResult}
        onClose={() => setShowTimetableReview(false)}
        hasExistingClasses={false}
        onConfirm={async classes => {
          await completeOnboarding(getProfilePayload());
          await importTimetableClasses(classes, 'replace');
          setShowTimetableReview(false);
        }}
      />

      {/* Calendar Review Modal */}
      <CalendarReviewModal
        visible={showCalendarReview}
        parsedResult={calendarResult}
        onClose={() => setShowCalendarReview(false)}
        hasExistingEntries={false}
        onConfirm={async (entries, _mode, teachingPeriod) => {
          await completeOnboarding(getProfilePayload());
          await importCalendarEntries(entries, 'replace', teachingPeriod);
          setShowCalendarReview(false);
        }}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 36,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
    marginBottom: 6,
  },
  description: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 14,
  },
  privacyText: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  row: {
    flexDirection: 'row',
  },
  setupHeading: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  setupSubtext: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  parsingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    marginBottom: 8,
  },
  parsingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  setupOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  optionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionDesc: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
});
