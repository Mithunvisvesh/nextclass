import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  Platform,
  Share,
} from 'react-native';
import { withPrefix } from '../profileOptions';
import { buildSimulatorPresets } from '../../core/simPresets';
import { FrameModal } from '../components/common/FrameModal';
import { useMobileSchedule } from '../../context/MobileScheduleContext';
import { useTheme } from '../../theme/theme';
import { ProfileModal } from '../components/modals/ProfileModal';
import { ThemePreference } from '../../storage/mobileStorage';
import {
  User,
  Moon,
  Sun,
  Smartphone,
  Play,
  Download,
  Upload,
  Trash2,
  Check,
  Clock,
  Calendar,
  ChevronRight,
  X,
} from 'lucide-react-native';
import { getTodayIsoString } from '../../core/timeUtils';
import { FieldErrors, validateSimulationInput } from '../../core/formValidation';

export const SettingsScreen: React.FC = () => {
  const {
    profile,
    saveProfile,
    themePreference,
    setThemePreference,
    isSimulationActive,
    simulatedDate,
    simulatedTime,
    setSimulatedDateTime,
    clearSimulation,
    exportBackupJson,
    importBackupJson,
    clearActiveData,
    setActiveTab,
    getSchedule,
    timetable,
  } = useMobileSchedule();

  // Starts from the real date, not a simulated one, so the list stays put
  // while the student tries presets.
  const simPresets = buildSimulatorPresets(getTodayIsoString(), getSchedule);
  const { colors } = useTheme();

  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [jsonModalVisible, setJsonModalVisible] = useState(false);
  const [jsonModalMode, setJsonModalMode] = useState<'export' | 'import'>('export');
  const [jsonContent, setJsonContent] = useState('');

  // Simulator local form
  const [simDateInput, setSimDateInput] = useState(simulatedDate || getTodayIsoString());
  const [simTimeInput, setSimTimeInput] = useState(simulatedTime || '08:15');
  const [simErrors, setSimErrors] = useState<FieldErrors>({});

  const handleOpenExport = () => {
    const data = exportBackupJson();
    setJsonContent(data);
    setJsonModalMode('export');
    setJsonModalVisible(true);
  };

  const [backupCopied, setBackupCopied] = useState(false);
  const handleSendBackup = async () => {
    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(jsonContent);
        setBackupCopied(true);
        setTimeout(() => setBackupCopied(false), 2000);
      } catch {
        Alert.alert('Could not copy', 'Select the text in the box and copy it instead.');
      }
      return;
    }
    try {
      await Share.share({ title: 'NextClass backup', message: jsonContent });
    } catch {
      Alert.alert('Could not share', 'Please try again.');
    }
  };

  const handleOpenImport = () => {
    setJsonContent('');
    setJsonModalMode('import');
    setJsonModalVisible(true);
  };

  const handleApplyImport = async () => {
    if (!jsonContent.trim()) {
      Alert.alert('Empty Input', 'Please paste valid NextClass JSON.');
      return;
    }
    const result = await importBackupJson(jsonContent);
    if (result.success) {
      Alert.alert('Success', 'Schedule backup successfully imported!');
      setJsonModalVisible(false);
    } else {
      Alert.alert('Import Failed', result.errors.join('\n'));
    }
  };

  const handleResetData = () => {
    Alert.alert(
      'Reset Schedule',
      'Are you sure you want to clear your current timetable and calendar? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await clearActiveData();
          },
        },
      ]
    );
  };

  const handleApplyCustomSimulation = () => {
    const validation = validateSimulationInput(simDateInput, simTimeInput);
    if (Object.keys(validation).length > 0) {
      setSimErrors(validation);
      return;
    }
    setSimErrors({});
    setSimulatedDateTime(simDateInput.trim(), simTimeInput.trim());
    Alert.alert('Simulation Active', `Simulating ${simDateInput} at ${simTimeInput}. Switch to Today view to test.`, [
      { text: 'Go to Today', onPress: () => setActiveTab('today') },
      { text: 'OK', style: 'cancel' },
    ]);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* 1. Student Profile Card */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <User size={20} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>Student Profile</Text>
        </View>

        <View style={styles.profileInfo}>
          <Text style={[styles.profileName, { color: colors.text }]}>
            {profile.name || 'Student'}
          </Text>
          {!!(profile.course || profile.department) && (
            <Text style={[styles.profileMeta, { color: colors.textSecondary }]}>
              {profile.course || profile.department}
            </Text>
          )}
          <View style={styles.semSecRow}>
            {[withPrefix('Semester', profile.semester), withPrefix('Section', profile.section)]
              .filter(Boolean)
              .map(text => (
                <View key={text} style={[styles.semSecBadge, { backgroundColor: colors.surfaceVariant }]}>
                  <Text style={[styles.semSecText, { color: colors.primary }]}>{text}</Text>
                </View>
              ))}
          </View>
        </View>

        <TouchableOpacity
          style={[styles.outlineBtn, { borderColor: colors.border }]}
          onPress={() => setProfileModalVisible(true)}
        >
          <Text style={[styles.outlineBtnText, { color: colors.text }]}>Edit Profile</Text>
          <ChevronRight size={14} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* 3. Theme Preferences (No purple AI theme!) */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Moon size={20} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>Appearance & Theme</Text>
        </View>

        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Professional Academic Theme (Sapphire/Royal Cobalt with Slate neutrals).
        </Text>

        <View style={styles.themeRow}>
          {(['system', 'light', 'dark'] as ThemePreference[]).map(themeOption => {
            const isSelected = themePreference === themeOption;
            const Icon =
              themeOption === 'system' ? Smartphone : themeOption === 'light' ? Sun : Moon;
            const label =
              themeOption === 'system' ? 'System' : themeOption === 'light' ? 'Light' : 'Dark';

            return (
              <TouchableOpacity
                key={themeOption}
                style={[
                  styles.themeTab,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.surfaceVariant,
                  },
                ]}
                onPress={() => setThemePreference(themeOption)}
              >
                <Icon size={16} color={isSelected ? '#FFFFFF' : colors.text} />
                <Text
                  style={[
                    styles.themeTabText,
                    { color: isSelected ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 4. Time Simulator */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Clock size={20} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>Schedule Simulator</Text>
        </View>

        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Test time-based logic, breaks, next-class countdowns, and academic day order shifts.
        </Text>

        {isSimulationActive ? (
          <View style={[styles.simActiveBox, { backgroundColor: colors.warningLight, borderColor: colors.warningBorder }]}>
            <Play size={16} color={colors.warning} />
            <Text style={[styles.simActiveText, { color: colors.warningText }]}>
              Simulating {simulatedDate} at {simulatedTime}
            </Text>
            <TouchableOpacity style={[styles.clearSimBtn, { backgroundColor: colors.surface }]} onPress={clearSimulation}>
              <Text style={[styles.clearSimText, { color: colors.warning }]}>Reset to Real Time</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={[styles.simInactiveText, { color: colors.textTertiary }]}>
            Running real system clock.
          </Text>
        )}

        {/* Simulator Inputs */}
        <View style={styles.simInputsRow}>
          <View style={{ flex: 3, marginRight: 8 }}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Date (YYYY-MM-DD)</Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.surfaceVariant, borderColor: colors.border, color: colors.text },
              ]}
              value={simDateInput}
              onChangeText={v => {
                setSimDateInput(v);
                setSimErrors(prev => ({ ...prev, simDate: undefined }));
              }}
              placeholder={getTodayIsoString()}
              placeholderTextColor={colors.textTertiary}
            />
            {simErrors.simDate ? (
              <Text style={[styles.simErrorText, { color: colors.danger }]}>{simErrors.simDate}</Text>
            ) : null}
          </View>
          <View style={{ flex: 2 }}>
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Time (HH:mm)</Text>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: colors.surfaceVariant, borderColor: colors.border, color: colors.text },
              ]}
              value={simTimeInput}
              onChangeText={v => {
                setSimTimeInput(v);
                setSimErrors(prev => ({ ...prev, simTime: undefined }));
              }}
              placeholder="08:15"
              placeholderTextColor={colors.textTertiary}
            />
            {simErrors.simTime ? (
              <Text style={[styles.simErrorText, { color: colors.danger }]}>{simErrors.simTime}</Text>
            ) : null}
          </View>
        </View>

        {/* Quick Presets, from the student's own schedule */}
        <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 10 }]}>
          Quick presets from your timetable:
        </Text>
        {simPresets.length === 0 ? (
          <Text style={[styles.simInactiveText, { color: colors.textTertiary }]}>
            {timetable.classes.length === 0
              ? 'Add your timetable to get presets.'
              : 'No classes in the next two weeks (holidays, vacation or outside your teaching period). Enter a date above instead.'}
          </Text>
        ) : (
          <View style={styles.presetWrap}>
            {simPresets.map(p => (
              <TouchableOpacity
                key={`${p.date}-${p.time}`}
                style={[styles.presetBtn, { backgroundColor: colors.surfaceVariant }]}
                onPress={() => {
                  setSimDateInput(p.date);
                  setSimTimeInput(p.time);
                  setSimulatedDateTime(p.date, p.time);
                }}
              >
                <Text style={[styles.presetText, { color: colors.text }]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 12 }]}
          onPress={handleApplyCustomSimulation}
        >
          <Play size={16} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>Apply Custom Simulation</Text>
        </TouchableOpacity>
      </View>

      {/* 5. Data Backup & Portability */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          <Download size={20} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>Data Portability</Text>
        </View>
        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Export or import your complete schedule and calendar in standard NextClass JSON format.
        </Text>

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[styles.outlineBtn, { borderColor: colors.primary, flex: 1 }]}
            onPress={handleOpenExport}
          >
            <Download size={16} color={colors.primary} />
            <Text style={[styles.outlineBtnText, { color: colors.primary }]}>Export JSON</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.outlineBtn, { borderColor: colors.primary, flex: 1 }]}
            onPress={handleOpenImport}
          >
            <Upload size={16} color={colors.primary} />
            <Text style={[styles.outlineBtnText, { color: colors.primary }]}>Import JSON</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 6. Danger Zone */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.tones.red.border }]}>
        <View style={styles.cardHeader}>
          <Trash2 size={20} color={colors.danger} />
          <Text style={[styles.cardTitle, { color: colors.danger }]}>Clear Data</Text>
        </View>
        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Clear all personal timetable slots and calendar entries in this workspace.
        </Text>
        <TouchableOpacity
          style={[styles.dangerBtnFull, { backgroundColor: colors.tones.red.bg }]}
          onPress={handleResetData}
        >
          <Trash2 size={16} color={colors.danger} />
          <Text style={[styles.dangerBtnText, { color: colors.danger }]}>Reset Workspace to Empty</Text>
        </TouchableOpacity>
      </View>

      {/* Profile Modal */}
      <ProfileModal
        visible={profileModalVisible}
        onClose={() => setProfileModalVisible(false)}
        onSave={saveProfile}
        initialProfile={profile}
      />

      {/* JSON Import/Export Modal */}
      <FrameModal visible={jsonModalVisible} animationType="slide" transparent onRequestClose={() => setJsonModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: colors.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {jsonModalMode === 'export' ? 'Export Schedule JSON' : 'Import Schedule JSON'}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setJsonModalVisible(false)}>
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalBody}>
              <Text style={[styles.modalHelp, { color: colors.textSecondary }]}>
                {jsonModalMode === 'export'
                  ? Platform.OS === 'web'
                  ? 'Copy this backup and keep it somewhere safe (notes, email, a file).'
                  : 'Share this backup to keep it somewhere safe: notes, email, Drive or a chat with yourself.'
                  : 'Paste a valid NextClass JSON export below to load.'}
              </Text>

              <TextInput
                style={[
                  styles.jsonInput,
                  {
                    backgroundColor: colors.surfaceVariant,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                multiline
                editable={jsonModalMode === 'import'}
                value={jsonContent}
                onChangeText={setJsonContent}
                placeholder="Paste NextClass JSON here..."
                placeholderTextColor={colors.textTertiary}
              />
            </View>

            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              {jsonModalMode === 'import' ? (
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  onPress={handleApplyImport}
                >
                  <Check size={16} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Validate & Import</Text>
                </TouchableOpacity>
              ) : (
                // On Android a read-only text box can't be selected, so the
                // backup goes out through the share sheet; on the web, Copy.
                <View style={styles.exportActions}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.primary, flex: 1 }]}
                    onPress={handleSendBackup}
                  >
                    <Upload size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>
                      {Platform.OS === 'web' ? (backupCopied ? 'Copied' : 'Copy backup') : 'Share backup'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { borderColor: colors.border }]}
                    onPress={() => setJsonModalVisible(false)}
                  >
                    <Text style={[styles.secondaryBtnText, { color: colors.text }]}>Done</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </View>
      </FrameModal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 36,
    gap: 16,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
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
  cardDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 12,
  },
  profileInfo: {
    marginBottom: 12,
  },
  profileName: {
    fontSize: 18,
    fontWeight: '700',
  },
  profileMeta: {
    fontSize: 13,
    marginTop: 2,
  },
  semSecRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  semSecBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  semSecText: {
    fontSize: 11,
    fontWeight: '700',
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  themeTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  simActiveBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  },
  simActiveText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  clearSimBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  clearSimText: {
    fontSize: 10,
    fontWeight: '700',
  },
  simInactiveText: {
    fontSize: 12,
    marginBottom: 10,
  },
  simInputsRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  simErrorText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  presetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  presetText: {
    fontSize: 11,
    fontWeight: '600',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  dangerBtnFull: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
  },
  dangerBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalSheet: {
    borderRadius: 16,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalBody: {
    padding: 16,
  },
  modalHelp: {
    fontSize: 12,
    marginBottom: 8,
  },
  jsonInput: {
    height: 180,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    textAlignVertical: 'top',
  },
  exportActions: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalFooter: {
    padding: 14,
    borderTopWidth: 1,
  },
});
