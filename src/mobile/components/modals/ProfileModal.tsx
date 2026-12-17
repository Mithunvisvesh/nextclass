import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
} from 'react-native';
import { FrameModal } from '../common/FrameModal';
import { UserProfile } from '../../../storage/mobileStorage';
import { useTheme } from '../../../theme/theme';
import { X, Check, User, ShieldCheck } from 'lucide-react-native';
import { DropdownSelect, DropdownOption } from '../common/DropdownSelect';
import {
  DEPARTMENT_OPTIONS,
  SEMESTER_OPTIONS,
  SECTION_OPTIONS,
  academicYearOptions,
  semesterTermMismatch,
  withSavedValue,
  withPrefix,
} from '../../profileOptions';

interface ProfileModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (profile: Partial<UserProfile>) => Promise<void>;
  initialProfile: UserProfile;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  visible,
  onClose,
  onSave,
  initialProfile,
}) => {
  const { colors } = useTheme();

  const [name, setName] = useState(initialProfile.name || '');
  const [department, setDepartment] = useState(
    initialProfile.department || initialProfile.course || ''
  );
  const [semester, setSemester] = useState(withPrefix('Semester', initialProfile.semester));
  const [section, setSection] = useState(withPrefix('Section', initialProfile.section));
  const [academicYear, setAcademicYear] = useState(initialProfile.academicYear || '');

  useEffect(() => {
    setName(initialProfile.name || '');
    setDepartment(
      initialProfile.department || initialProfile.course || ''
    );
    setSemester(withPrefix('Semester', initialProfile.semester));
    setSection(withPrefix('Section', initialProfile.section));
    setAcademicYear(initialProfile.academicYear || '');
  }, [initialProfile, visible]);

  const handleSave = async () => {
    await onSave({
      name: name.trim() || 'Student',
      course: department,
      department,
      semester,
      section,
      academicYear,
    });
    onClose();
  };

  return (
    <FrameModal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {/* "padding" on Android too: it pads only by the part of the keyboard that
          overlaps, so it adds nothing when Android has already made room. */}
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.overlay}
      >
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerLeft}>
              <User size={18} color={colors.primary} />
              <Text style={[styles.title, { color: colors.text }]}>Local Profile Setup</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Local Storage Privacy Badge */}
            <View style={[styles.privacyPill, { backgroundColor: colors.surfaceVariant }]}>
              <ShieldCheck size={14} color={colors.primary} />
              <Text style={[styles.privacyText, { color: colors.textSecondary }]}>
                100% Local Profile • Stored only on your device
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Your Name</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                placeholder="e.g. John Doe"
                placeholderTextColor={colors.textTertiary}
                value={name}
                onChangeText={setName}
              />
            </View>

            <DropdownSelect
              label="Department"
              value={department}
              placeholder="Select Department"
              options={withSavedValue(DEPARTMENT_OPTIONS, department)}
              onSelect={setDepartment}
            />

            <View style={styles.row}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <DropdownSelect
                  label="Semester"
                  value={semester}
                  placeholder="Select Semester"
                  options={withSavedValue(SEMESTER_OPTIONS, semester)}
                  onSelect={setSemester}
                />
              </View>
              <View style={{ flex: 1 }}>
                <DropdownSelect
                  label="Section"
                  value={section}
                  placeholder="Select Section"
                  options={withSavedValue(SECTION_OPTIONS, section)}
                  onSelect={setSection}
                />
              </View>
            </View>

            <DropdownSelect
              label="Academic Year"
              value={academicYear}
              placeholder="Select Academic Year"
              options={withSavedValue(academicYearOptions(), academicYear)}
              onSelect={setAcademicYear}
            />
            {semesterTermMismatch(semester, academicYear) && (
              <Text style={{ color: colors.warning, fontSize: 12, marginTop: 6 }}>
                {semesterTermMismatch(semester, academicYear)}
              </Text>
            )}
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              onPress={handleSave}
            >
              <Check size={18} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>Save Local Profile</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </FrameModal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 14,
  },
  privacyText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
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
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  saveBtn: {
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
