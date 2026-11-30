import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeDollarSign,
  Banknote,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarRange,
  Camera,
  Database,
  Flame,
  Lock,
  Menu,
  Moon,
  PieChart,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sun,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AersLookupPanel } from './components/AersLookupPanel';
import { AlertsNotificationsPanel } from './components/AlertsNotificationsPanel';
import { AnalyticsAllInOneReportBar } from './components/AnalyticsAllInOneReportBar';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { BackupSettingsPanel } from './components/BackupSettingsPanel';
import { BelowOneRatioPanel } from './components/BelowOneRatioPanel';
import { BelowThreeCollectionPanel } from './components/BelowThreeCollectionPanel';
import { BmPortfolioAnalyticsPanel } from './components/BmPortfolioAnalyticsPanel';
import { FbIncentivePanel } from './components/FbIncentivePanel';
import { KpiStrip } from './components/KpiStrip';
import { MobileNavigationShell, type MobileNavItem } from './components/MobileNavigationShell';
import { MonthlyProductPerformancePanel } from './components/MonthlyProductPerformancePanel';
import { NextMonthBorderlineCardsPanel } from './components/NextMonthBorderlineCardsPanel';
import { OfficeTypeBreakdownPanel } from './components/OfficeTypeBreakdownPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StaffFollowUpMonitorPanel } from './components/StaffFollowUpMonitorPanel';
import { TrendsEvaluationPanel } from './components/TrendsEvaluationPanel';
import { UniversalSnapshotManager, type SnapshotMode } from './components/UniversalSnapshotManager';
import { UploadHistoryPanel } from './components/UploadHistoryPanel';
import { WeeklyBackupPromptModal } from './components/WeeklyBackupPromptModal';
import { WorstCasePanel } from './components/WorstCasePanel';
import { XpRewardsHubPanel } from './components/XpRewardsHubPanel';
import { useLanguage } from './contexts/LanguageContext';
import strategyHeroImg from './assets/images/finance_strategy_hero_1795684833730.jpg';
import type {
  AersMetadata,
  AersRecord,
  CompactContractSnapshot,
  FbIncentiveColumnMapping,
  FbIncentiveReportDataset,
  FileUploadHistoryEntry,
  HistoricalMonthDataset,
  MonthlySnapshot,
  MrpEnrichment,
  NavSection,
  NotificationPreferences,
  OpeningOfficerBaseline,
  StaffAssignedContract,
  WeeklyBackupSchedule,
} from './types/recovery';
import {
  buildDailyAersSnapshot,
  buildOpeningOfficerBaseline,
  captureSystemActiveDateTime,
  getBranchPortfolioTotals,
  getOfficerByOfficeType,
  getTodayISO,
  isBorderlineNplAccount,
  parseAersWorkbook,
  playAlertChime,
} from './utils/recoveryEngine';
import {
  clearActivePortfolioIDB,
  fetchLiveCloudData,
  getPayloadTimestampMs,
  notifyLocalTabsOfUpdate,
  publishLiveCloudData,
  readActivePortfolioFromIDB,
  readCompactLookupFromIDB,
  setSessionAdminToken,
  subscribeLocalTabUpdates,
  writeActivePortfolioToIDB,
  writeCompactLookupToIDB,
} from './utils/githubSync';
import {
  DEFAULT_WEEKLY_BACKUP_SCHEDULE,
  evaluateWeeklyBackupSchedule,
} from './utils/weeklyBackup';

const STORAGE_KEYS = {
  TRACKED: 'wg_v2_tracked_contracts',
  AERS_MASTER: 'wg_v2_aers_master',
  AERS_META: 'wg_v2_aers_meta',
  MRP_MAP: 'wg_v2_mrp_map',
  OPENING_BASELINE: 'wg_v2_opening_baseline',
  SNAPSHOTS: 'wg_v2_monthly_snapshots',
  STAFF_ASSIGNMENTS: 'wg_v2_staff_assignments',
  UPLOAD_HISTORY: 'wg_v2_upload_history',
  HISTORICAL_MONTHS: 'wg_v2_historical_months',
  FB_INCENTIVE: 'wg_v2_fb_incentive',
  WEEKLY_BACKUP: 'wg_v2_weekly_backup_schedule',
  NOTIF_PREFS: 'wg_v2_notification_prefs',
  THEME: 'wg_v2_theme',
  ACTIVE_UPDATED_AT: 'wg_v2_active_updated_at',
  BACKUP_SNOOZE_UNTIL: 'wg_v2_backup_snooze_until',
};

const COMPANY_LOGO_URL = `${import.meta.env.BASE_URL}og-cc.png`;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function runDataSanitizer<T>(
  _source: string,
  raw: unknown,
  fallback: T,
  sanitizer: (input: unknown) => T,
): T {
  try {
    return sanitizer(raw);
  } catch {
    return fallback;
  }
}

function coerceStringField(obj: Record<string, unknown>, field: string, defaultValue = ''): string {
  const val = obj[field];
  if (val === undefined || val === null) return defaultValue;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return defaultValue;
}

function coerceNumberField(obj: Record<string, unknown>, field: string, defaultValue = 0): number {
  const val = obj[field];
  if (val === undefined || val === null || val === '') return defaultValue;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number(val.replace(/,/g, '').trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return defaultValue;
}

const AERS_STRING_FIELDS = [
  'no',
  'cusName',
  'contractDate',
  'nextDueDate',
  'lastPayDate',
  'contractStatus',
  'recoveryStatus',
  'marketingOfficer',
  'recoveryOfficer',
  'currentStock',
  'department',
  'address',
  'mobileNo',
  'nplReason',
  'worstCaseProduct',
  'officeType',
  'currentRc',
] as const;

const AERS_NUMBER_FIELDS = [
  'opAge',
  'currentAge',
  'opBalDebtor',
  'closingDebtor',
  'dueBudgetMonth',
  'currentMonthDue',
  'totalCollection',
  'cashColl',
  'capitalOutstanding',
  'interestInSuspense',
  'actualDpd',
  'monthEndForecastDpd',
  'minAmountToReverseNpl',
  'opNpl',
  'npl',
  'lastPaidAmount',
  'financeAmount',
  'opCapitalOutstanding',
  'totalEfforts',
  'assignOfficerEfforts',
] as const;

function sanitizeAersList(raw: unknown, source = 'aersRecords'): AersRecord[] {
  return runDataSanitizer<AersRecord[]>(source, raw, [], (input) => {
    if (!Array.isArray(input)) return [];
    const result: AersRecord[] = [];
    input.forEach((item) => {
      if (!isPlainObject(item)) return;
      const rawContractNo = item.contractNo;
      const contractNo =
        typeof rawContractNo === 'string'
          ? rawContractNo.trim()
          : typeof rawContractNo === 'number' && Number.isFinite(rawContractNo)
            ? String(rawContractNo)
            : '';
      if (!contractNo) return;
      const cleaned: Record<string, unknown> = { ...item, contractNo };
      for (const field of AERS_STRING_FIELDS) {
        cleaned[field] = coerceStringField(item, field);
      }
      for (const field of AERS_NUMBER_FIELDS) {
        cleaned[field] = coerceNumberField(item, field);
      }
      result.push(cleaned as unknown as AersRecord);
    });
    return result;
  });
}

function sanitizeStaffAssignments(raw: unknown, source = 'staffAssignments'): StaffAssignedContract[] {
  return runDataSanitizer<StaffAssignedContract[]>(source, raw, [], (input) => {
    if (!Array.isArray(input)) return [];
    const result: StaffAssignedContract[] = [];
    input.forEach((item) => {
      if (!isPlainObject(item)) return;
      const contractNo = String(item.contractNo || '').trim();
      const staffName = String(item.staffName || '').trim();
      const monthKey = String(item.monthKey || '').trim();
      if (!contractNo || !staffName || !monthKey) return;
      result.push({
        contractNo,
        staffName,
        monthKey,
        assignedAt: String(item.assignedAt || new Date().toISOString().slice(0, 10)),
        assignedOpAge: Number(item.assignedOpAge || 0),
        assignedOpDebtor: typeof item.assignedOpDebtor === 'number' ? item.assignedOpDebtor : undefined,
        assignedDebtor: Number(item.assignedDebtor || 0),
        assignedOpNpl: typeof item.assignedOpNpl === 'number' ? item.assignedOpNpl : undefined,
        assignedNpl: Number(item.assignedNpl || 0),
        assignedDue: Number(item.assignedDue || 0),
        assignedCollection: Number(item.assignedCollection || 0),
        assignedCusName: typeof item.assignedCusName === 'string' ? item.assignedCusName : undefined,
        assignedCurrentAge: typeof item.assignedCurrentAge === 'number' ? item.assignedCurrentAge : undefined,
        assignedActualDpd: typeof item.assignedActualDpd === 'number' ? item.assignedActualDpd : undefined,
        assignedLastPayDate: typeof item.assignedLastPayDate === 'string' ? item.assignedLastPayDate : undefined,
        assignedLastPaidAmount: typeof item.assignedLastPaidAmount === 'number' ? item.assignedLastPaidAmount : undefined,
        assignedAssignEfforts: typeof item.assignedAssignEfforts === 'number' ? item.assignedAssignEfforts : undefined,
        assignedTotalEfforts: typeof item.assignedTotalEfforts === 'number' ? item.assignedTotalEfforts : undefined,
        note: typeof item.note === 'string' ? item.note : undefined,
      });
    });
    return result;
  });
}

function sanitizeMrpMap(raw: unknown, source = 'mrpMap'): Map<string, MrpEnrichment> {
  return runDataSanitizer<Map<string, MrpEnrichment>>(source, raw, new Map(), (input) => {
    const map = new Map<string, MrpEnrichment>();
    if (input === null || input === undefined) return map;
    const entries: [string, unknown][] =
      input instanceof Map
        ? Array.from(input.entries()).map(([k, v]) => [String(k), v])
        : isPlainObject(input)
          ? Object.entries(input)
          : [];
    for (const [k, v] of entries) {
      if (!isPlainObject(v)) continue;
      const obj = v as unknown as MrpEnrichment;
      map.set(k, {
        ...obj,
        nplCategory: coerceStringField(v, 'nplCategory'),
        bucketMovement: coerceStringField(v, 'bucketMovement'),
        impairmentStage: coerceStringField(v, 'impairmentStage'),
        recoveryAttention: coerceStringField(v, 'recoveryAttention'),
        notPaidSummary: coerceStringField(v, 'notPaidSummary'),
        paymentPattern: Array.isArray(v.paymentPattern) ? v.paymentPattern : [],
      });
    }
    return map;
  });
}

function sanitizeSnapshotsList(raw: unknown, source = 'monthlySnapshots'): MonthlySnapshot[] {
  return runDataSanitizer<MonthlySnapshot[]>(source, raw, [], (input) => {
    if (!Array.isArray(input)) return [];
    const result: MonthlySnapshot[] = [];
    input.forEach((item, index) => {
      if (!isPlainObject(item)) return;
      const id = coerceStringField(item, 'id', `snap_${index}`);
      const snapshotDate = coerceStringField(item, 'snapshotDate');
      if (!snapshotDate) return;
      result.push({
        ...(item as unknown as MonthlySnapshot),
        id,
        snapshotDate,
        label: coerceStringField(item, 'label', snapshotDate),
        trackedCount: coerceNumberField(item, 'trackedCount'),
        trackedDebtor: coerceNumberField(item, 'trackedDebtor'),
        trackedNpl: coerceNumberField(item, 'trackedNpl'),
        nplSavedAmount: coerceNumberField(item, 'nplSavedAmount'),
        nplSavedCount: coerceNumberField(item, 'nplSavedCount'),
        newNplAmount: coerceNumberField(item, 'newNplAmount'),
        fallenNplCount: coerceNumberField(item, 'fallenNplCount'),
        collectionPct: coerceNumberField(item, 'collectionPct'),
      });
    });
    return result;
  });
}

function sanitizeOpeningBaseline(raw: unknown, source = 'openingBaseline'): OpeningOfficerBaseline | null {
  return runDataSanitizer<OpeningOfficerBaseline | null>(source, raw, null, (input) => {
    if (input === null || input === undefined || !isPlainObject(input)) return null;
    const rawByOfficer = input.byOfficer;
    const cleanByOfficer: OpeningOfficerBaseline['byOfficer'] = {};
    if (isPlainObject(rawByOfficer)) {
      for (const [officerKey, totals] of Object.entries(rawByOfficer)) {
        if (!isPlainObject(totals)) continue;
        cleanByOfficer[officerKey] = {
          openingCount: coerceNumberField(totals, 'openingCount'),
          openingDebtor: coerceNumberField(totals, 'openingDebtor'),
          openingNpl: coerceNumberField(totals, 'openingNpl'),
          openingNplCount: coerceNumberField(totals, 'openingNplCount'),
        };
      }
    }
    return {
      printedDateTime: coerceStringField(input, 'printedDateTime'),
      byOfficer: cleanByOfficer,
    };
  });
}

function sanitizeUploadHistoryList(raw: unknown): FileUploadHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const validTypes = new Set(['AERS Workbook', 'JSON Backup Restore', 'Manual Live Publish']);
  const validStatuses = new Set(['local_only', 'published_live', 'sync_failed']);
  const result: FileUploadHistoryEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const rawStatus = String(item.cloudSyncStatus || 'local_only');
    result.push({
      id: String(item.id || `upl_${result.length}`),
      fileName: String(item.fileName || 'Uploaded File'),
      fileType: validTypes.has(String(item.fileType))
        ? (item.fileType as FileUploadHistoryEntry['fileType'])
        : 'AERS Workbook',
      fileSizeBytes: typeof item.fileSizeBytes === 'number' ? item.fileSizeBytes : undefined,
      uploadedAtIso: String(item.uploadedAtIso || ''),
      systemDate: String(item.systemDate || ''),
      systemTime: String(item.systemTime || ''),
      systemDateTimeLabel: String(item.systemDateTimeLabel || ''),
      timeZone: String(item.timeZone || 'Local'),
      excelPrintedDateTime:
        typeof item.excelPrintedDateTime === 'string' ? item.excelPrintedDateTime : undefined,
      recordsCount: Number(item.recordsCount || 0),
      totalPortfolioCount:
        typeof item.totalPortfolioCount === 'number' ? item.totalPortfolioCount : undefined,
      nplCount: typeof item.nplCount === 'number' ? item.nplCount : undefined,
      closingNplAmount:
        typeof item.closingNplAmount === 'number' ? item.closingNplAmount : undefined,
      snapshotAction: typeof item.snapshotAction === 'string' ? item.snapshotAction : undefined,
      cloudSyncStatus: validStatuses.has(rawStatus)
        ? (rawStatus as FileUploadHistoryEntry['cloudSyncStatus'])
        : 'local_only',
      uploadedBy: String(item.uploadedBy || 'Admin'),
    });
  }
  return result.slice(0, 200);
}

function readJsonStorageSafe(key: string): { found: boolean; value: unknown } {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { found: false, value: undefined };
    return { found: true, value: JSON.parse(raw) };
  } catch {
    return { found: false, value: undefined };
  }
}

function readObjectStorage<T extends object>(key: string, fallback: T): T {
  const { found, value } = readJsonStorageSafe(key);
  if (!found) return fallback;
  return runDataSanitizer<T>(`localStorage:${key}`, value, fallback, (input) => {
    if (!isPlainObject(input)) return fallback;
    return { ...fallback, ...(input as T) };
  });
}

function readNullableObjectStorage<T extends object>(key: string): T | null {
  const { found, value } = readJsonStorageSafe(key);
  if (!found || value === null) return null;
  return runDataSanitizer<T | null>(`localStorage:${key}`, value, null, (input) => {
    if (!isPlainObject(input)) return null;
    return input as T;
  });
}

function writeJsonStorageSafe(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage 5MB quota overflow; full state stays safe in IndexedDB
  }
}

interface ToastBanner {
  id: number;
  title: string;
  detail: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const { t } = useLanguage();
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark';
    } catch {
      return false;
    }
  });

  const [aersRecords, setAersRecords] = useState<AersRecord[]>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.AERS_MASTER);
    return found ? sanitizeAersList(value, `localStorage:${STORAGE_KEYS.AERS_MASTER}`) : [];
  });

  const [aersMeta, setAersMeta] = useState<AersMetadata | null>(() =>
    readNullableObjectStorage<AersMetadata>(STORAGE_KEYS.AERS_META),
  );

  const [openingBaseline, setOpeningBaseline] = useState<OpeningOfficerBaseline | null>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.OPENING_BASELINE);
    return found ? sanitizeOpeningBaseline(value) : null;
  });

  const [monthlySnapshots, setMonthlySnapshots] = useState<MonthlySnapshot[]>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.SNAPSHOTS);
    return found ? sanitizeSnapshotsList(value) : [];
  });

  const [staffAssignments, setStaffAssignments] = useState<StaffAssignedContract[]>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.STAFF_ASSIGNMENTS);
    return found ? sanitizeStaffAssignments(value) : [];
  });

  const [uploadHistory, setUploadHistory] = useState<FileUploadHistoryEntry[]>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.UPLOAD_HISTORY);
    return found ? sanitizeUploadHistoryList(value) : [];
  });

  const [uploadedHistoricalMonths, setUploadedHistoricalMonths] = useState<
    HistoricalMonthDataset[]
  >(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.HISTORICAL_MONTHS);
    return found && Array.isArray(value) ? (value as HistoricalMonthDataset[]) : [];
  });

  const [fbIncentiveReport, setFbIncentiveReport] =
    useState<FbIncentiveReportDataset | null>(() => {
      const { found, value } = readJsonStorageSafe(STORAGE_KEYS.FB_INCENTIVE);
      return found && isPlainObject(value) && Array.isArray(value.sheets)
        ? (value as unknown as FbIncentiveReportDataset)
        : null;
    });

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    readObjectStorage<NotificationPreferences>(STORAGE_KEYS.NOTIF_PREFS, {
      enabled: true,
      soundEnabled: true,
      hourlyReminder: true,
    }),
  );

  const [weeklyBackupSchedule, setWeeklyBackupSchedule] =
    useState<WeeklyBackupSchedule>(() =>
      readObjectStorage<WeeklyBackupSchedule>(
        STORAGE_KEYS.WEEKLY_BACKUP,
        DEFAULT_WEEKLY_BACKUP_SCHEDULE,
      ),
    );
  const [weeklyBackupPromptOpen, setWeeklyBackupPromptOpen] = useState(false);

  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [settingsSubTab, setSettingsSubTab] = useState<'lookup' | 'history' | 'backup'>('lookup');
  const [mrpMap, setMrpMap] = useState<Map<string, MrpEnrichment>>(() => {
    const { found, value } = readJsonStorageSafe(STORAGE_KEYS.MRP_MAP);
    return found ? sanitizeMrpMap(value) : new Map<string, MrpEnrichment>();
  });

  const [compactLookup, setCompactLookup] = useState<Record<string, CompactContractSnapshot>>({});
  const [selectedOfficer, setSelectedOfficer] = useState<string>('ALL');
  const [animKey, setAnimKey] = useState(0);
  const [isHydratingCache, setIsHydratingCache] = useState(true);
  const [isUploadingAers, setIsUploadingAers] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [snapshotMode, setSnapshotMode] = useState<SnapshotMode>('off');
  const [hoverSnapEnabled] = useState(true);

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAdmin = Boolean(adminToken);

  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  // Refs for fresh async access inside Auto-Sync / IDB hydration without re-triggering mount effects
  const aersRecordsRef = useRef(aersRecords);
  aersRecordsRef.current = aersRecords;
  const aersMetaRef = useRef(aersMeta);
  aersMetaRef.current = aersMeta;
  const mrpMapRef = useRef(mrpMap);
  mrpMapRef.current = mrpMap;
  const compactLookupRef = useRef(compactLookup);
  compactLookupRef.current = compactLookup;
  const openingBaselineRef = useRef(openingBaseline);
  openingBaselineRef.current = openingBaseline;
  const monthlySnapshotsRef = useRef(monthlySnapshots);
  monthlySnapshotsRef.current = monthlySnapshots;
  const staffAssignmentsRef = useRef(staffAssignments);
  staffAssignmentsRef.current = staffAssignments;
  const uploadHistoryRef = useRef(uploadHistory);
  uploadHistoryRef.current = uploadHistory;
  const uploadedHistoricalMonthsRef = useRef(uploadedHistoricalMonths);
  uploadedHistoricalMonthsRef.current = uploadedHistoricalMonths;
  const fbIncentiveReportRef = useRef(fbIncentiveReport);
  fbIncentiveReportRef.current = fbIncentiveReport;

  const isUploadingRef = useRef(false);
  const isSyncingCloudRef = useRef(false);
  const lastCloudCheckAtMsRef = useRef(0);
  const hydrationCompleteRef = useRef(false);
  const idbHydrationPromiseRef = useRef<Promise<void>>(Promise.resolve());

  // Authoritative active dataset timestamp (ms) across localStorage + IndexedDB + Cloud
  const activeUpdatedAtMsRef = useRef<number>((() => {
    try {
      const storedIso = localStorage.getItem(STORAGE_KEYS.ACTIVE_UPDATED_AT);
      const fromKey = getPayloadTimestampMs(storedIso, null);
      if (fromKey > 0) return fromKey;
    } catch {
      // Ignore storage access errors
    }
    return getPayloadTimestampMs(null, aersMeta);
  })());

  const persistActiveUpdatedAt = useCallback((iso: string) => {
    const ms = getPayloadTimestampMs(iso, null);
    if (ms > 0) {
      activeUpdatedAtMsRef.current = ms;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_UPDATED_AT, iso);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    setSessionAdminToken(adminToken);
  }, [adminToken]);

  const [toast, setToast] = useState<ToastBanner | null>(null);

  const showToast = useCallback(
    (title: string, detail: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ id: Date.now(), title, detail, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);

  const persistFullPortfolioToIDB = useCallback(
    async (overrides?: {
      aersRecords?: AersRecord[];
      aersMeta?: AersMetadata | null;
      mrpMap?: Map<string, MrpEnrichment>;
      compactLookup?: Record<string, CompactContractSnapshot>;
      openingBaseline?: OpeningOfficerBaseline | null;
      monthlySnapshots?: MonthlySnapshot[];
      staffAssignments?: StaffAssignedContract[];
      uploadHistory?: FileUploadHistoryEntry[];
      historicalMonths?: HistoricalMonthDataset[];
      fbIncentiveReport?: FbIncentiveReportDataset | null;
      updatedAt?: string;
      updatedBy?: string;
      source?: 'local_upload' | 'cloud_sync' | 'backup_restore';
    }) => {
      const records = overrides?.aersRecords ?? aersRecordsRef.current;
      const meta = overrides?.aersMeta !== undefined ? overrides.aersMeta : aersMetaRef.current;
      const mrp = overrides?.mrpMap ?? mrpMapRef.current;
      const lookup = overrides?.compactLookup ?? compactLookupRef.current;
      const baseline =
        overrides?.openingBaseline !== undefined
          ? overrides.openingBaseline
          : openingBaselineRef.current;
      const updatedAt =
        overrides?.updatedAt ||
        (activeUpdatedAtMsRef.current > 0
          ? new Date(activeUpdatedAtMsRef.current).toISOString()
          : new Date().toISOString());

      await writeActivePortfolioToIDB({
        aersRecords: records,
        aersMeta: meta,
        mrpMap: Object.fromEntries(mrp),
        compactLookup: lookup,
        openingBaseline: baseline,
        updatedAt,
        updatedBy: overrides?.updatedBy,
        source: overrides?.source,
        monthlySnapshots: overrides?.monthlySnapshots ?? monthlySnapshotsRef.current,
        staffAssignments: overrides?.staffAssignments ?? staffAssignmentsRef.current,
        uploadHistory: overrides?.uploadHistory ?? uploadHistoryRef.current,
        historicalMonths: overrides?.historicalMonths ?? uploadedHistoricalMonthsRef.current,
        fbIncentiveReport:
          overrides?.fbIncentiveReport !== undefined
            ? overrides.fbIncentiveReport
            : fbIncentiveReportRef.current,
      });
    },
    [],
  );

  // Phase 1: Unconditional Lazy-Load from IndexedDB on Mount (prevents repetitive re-uploads even when localStorage 5MB quota drops)
  useEffect(() => {
    let cancelled = false;

    const promise = (async () => {
      try {
        const cached = await readActivePortfolioFromIDB();
        if (cancelled) return;

        if (cached && Array.isArray(cached.aersRecords) && cached.aersRecords.length > 0 && !isUploadingRef.current) {
          const idbTs = getPayloadTimestampMs(cached.updatedAt, cached.aersMeta);
          const localTs = activeUpdatedAtMsRef.current;
          const localEmpty = aersRecordsRef.current.length === 0;

          if (localEmpty || idbTs >= localTs) {
            const cleanedRecords = sanitizeAersList(cached.aersRecords, 'idb:aersRecords');
            const cleanedMeta = cached.aersMeta ?? null;
            const cleanedMrp = isPlainObject(cached.mrpMap)
              ? sanitizeMrpMap(cached.mrpMap, 'idb:mrpMap')
              : new Map<string, MrpEnrichment>();
            const cleanedLookup = isPlainObject(cached.compactLookup)
              ? (cached.compactLookup as Record<string, CompactContractSnapshot>)
              : {};
            const cleanedBaseline = cached.openingBaseline
              ? sanitizeOpeningBaseline(cached.openingBaseline, 'idb:openingBaseline')
              : null;

            setAersRecords(cleanedRecords);
            setAersMeta(cleanedMeta);
            setMrpMap(cleanedMrp);
            if (Object.keys(cleanedLookup).length > 0) {
              setCompactLookup(cleanedLookup);
            }
            if (cleanedBaseline) {
              setOpeningBaseline(cleanedBaseline);
            }
            if (Array.isArray(cached.monthlySnapshots) && cached.monthlySnapshots.length > 0) {
              setMonthlySnapshots(sanitizeSnapshotsList(cached.monthlySnapshots, 'idb:snapshots'));
            }
            if (Array.isArray(cached.staffAssignments) && cached.staffAssignments.length > 0) {
              setStaffAssignments(sanitizeStaffAssignments(cached.staffAssignments, 'idb:assignments'));
            }
            if (Array.isArray(cached.uploadHistory) && cached.uploadHistory.length > 0) {
              setUploadHistory(sanitizeUploadHistoryList(cached.uploadHistory));
            }
            if (Array.isArray(cached.historicalMonths) && cached.historicalMonths.length > 0) {
              setUploadedHistoricalMonths(cached.historicalMonths);
            }
            if (
              cached.fbIncentiveReport &&
              isPlainObject(cached.fbIncentiveReport) &&
              Array.isArray(cached.fbIncentiveReport.sheets)
            ) {
              setFbIncentiveReport(cached.fbIncentiveReport);
            }
            if (cached.updatedAt) {
              persistActiveUpdatedAt(cached.updatedAt);
            } else if (idbTs > 0) {
              persistActiveUpdatedAt(new Date(idbTs).toISOString());
            }
            setAnimKey((k) => k + 1);
          }
        }
      } catch {
        // Ignore IDB errors
      }

      if (cancelled) return;

      if (Object.keys(compactLookupRef.current).length === 0) {
        try {
          const cachedLookup = await readCompactLookupFromIDB();
          if (!cancelled && cachedLookup && Object.keys(cachedLookup).length > 0) {
            setCompactLookup(cachedLookup);
          }
        } catch {
          // Ignore
        }
      }
    })().finally(() => {
      hydrationCompleteRef.current = true;
      if (!cancelled) {
        setIsHydratingCache(false);
      }
    });

    idbHydrationPromiseRef.current = promise;

    return () => {
      cancelled = true;
    };
  }, [persistActiveUpdatedAt]);

  // Phase 2: Intelligent Cloud / GitHub Auto-Sync (waits for IDB timestamp, never overwrites newer local upload)
  const syncFromLiveCloud = useCallback(
    async (
      silent = true,
      options?: { background?: boolean; force?: boolean },
    ): Promise<boolean> => {
      await idbHydrationPromiseRef.current;

      if (isUploadingRef.current) return false;
      if (isSyncingCloudRef.current && !options?.force) return false;

      isSyncingCloudRef.current = true;
      lastCloudCheckAtMsRef.current = Date.now();
      setIsSyncingCloud(true);

      try {
        const cloud = await fetchLiveCloudData({
          background: options?.background ?? silent,
        });
        const checkedSys = captureSystemActiveDateTime();
        setLastCloudSyncAt(checkedSys.displayLabel);

        if (!cloud || !Array.isArray(cloud.aersRecords) || cloud.aersRecords.length === 0) {
          if (!silent) {
            showToast('No Cloud Snapshot', 'No remote AERS records found.', 'info');
          }
          return false;
        }

        const cloudTs = getPayloadTimestampMs(cloud.updatedAt, cloud.aersMeta);
        const localTs = activeUpdatedAtMsRef.current;
        const localHasData = aersRecordsRef.current.length > 0;

        // Preserve strictly newer local workbook uploads unless local dataset is empty or cloud is strictly newer
        if (localHasData && cloudTs > 0 && localTs > 0 && cloudTs <= localTs + 1000) {
          if (!silent) {
            if (localTs > cloudTs + 1000) {
              showToast(
                'Local Upload Active',
                'Your newer local workbook upload is active and preserved.',
                'info',
              );
            } else {
              showToast(
                'Already Up to Date',
                `Latest snapshot (${cloud.aersMeta?.fileName || 'Live Data'}) is already active.`,
                'success',
              );
            }
          }
          return false;
        }

        const sanitizedRecords = sanitizeAersList(cloud.aersRecords, 'cloud:aersRecords');
        if (sanitizedRecords.length === 0) {
          if (!silent) {
            showToast('Cloud Snapshot Empty', 'Remote dataset contained no valid accounts.', 'info');
          }
          return false;
        }

        const sanitizedMeta = cloud.aersMeta ?? null;
        const sanitizedMrp = cloud.mrpMap
          ? sanitizeMrpMap(cloud.mrpMap, 'cloud:mrpMap')
          : new Map<string, MrpEnrichment>();
        const sanitizedLookup = isPlainObject(cloud.compactLookup)
          ? (cloud.compactLookup as Record<string, CompactContractSnapshot>)
          : {};
        const sanitizedBaseline = cloud.openingBaseline
          ? sanitizeOpeningBaseline(cloud.openingBaseline, 'cloud:openingBaseline')
          : null;
        const sanitizedSnapshots = Array.isArray(cloud.monthlySnapshots)
          ? sanitizeSnapshotsList(cloud.monthlySnapshots, 'cloud:snapshots')
          : monthlySnapshotsRef.current;
        const sanitizedAssignments = Array.isArray(cloud.staffAssignments)
          ? sanitizeStaffAssignments(cloud.staffAssignments, 'cloud:assignments')
          : staffAssignmentsRef.current;
        const sanitizedHistory = Array.isArray(cloud.uploadHistory)
          ? sanitizeUploadHistoryList(cloud.uploadHistory)
          : uploadHistoryRef.current;
        const sanitizedHistoricalMonths = Array.isArray(cloud.historicalMonths)
          ? cloud.historicalMonths
          : uploadedHistoricalMonthsRef.current;
        const sanitizedFbReport =
          cloud.fbIncentiveReport !== undefined
            ? cloud.fbIncentiveReport
            : fbIncentiveReportRef.current;

        const appliedUpdatedAt =
          cloud.updatedAt ||
          sanitizedMeta?.uploadedAt ||
          new Date().toISOString();

        setAersRecords(sanitizedRecords);
        setAersMeta(sanitizedMeta);
        setMrpMap(sanitizedMrp);
        if (Object.keys(sanitizedLookup).length > 0) {
          setCompactLookup(sanitizedLookup);
        }
        if (sanitizedBaseline) {
          setOpeningBaseline(sanitizedBaseline);
        }
        if (Array.isArray(cloud.monthlySnapshots)) {
          setMonthlySnapshots(sanitizedSnapshots);
        }
        if (Array.isArray(cloud.staffAssignments)) {
          setStaffAssignments(sanitizedAssignments);
        }
        if (Array.isArray(cloud.uploadHistory)) {
          setUploadHistory(sanitizedHistory);
        }
        if (Array.isArray(cloud.historicalMonths)) {
          setUploadedHistoricalMonths(sanitizedHistoricalMonths);
        }
        if (cloud.fbIncentiveReport !== undefined) {
          setFbIncentiveReport(sanitizedFbReport);
        }

        persistActiveUpdatedAt(appliedUpdatedAt);
        setAnimKey((k) => k + 1);

        await persistFullPortfolioToIDB({
          aersRecords: sanitizedRecords,
          aersMeta: sanitizedMeta,
          mrpMap: sanitizedMrp,
          compactLookup: sanitizedLookup,
          openingBaseline: sanitizedBaseline,
          monthlySnapshots: sanitizedSnapshots,
          staffAssignments: sanitizedAssignments,
          uploadHistory: sanitizedHistory,
          historicalMonths: sanitizedHistoricalMonths,
          fbIncentiveReport: sanitizedFbReport,
          updatedAt: appliedUpdatedAt,
          updatedBy: cloud.updatedBy || 'Cloud Sync',
          source: 'cloud_sync',
        }).catch(() => {});

        if (!silent || localHasData) {
          showToast(
            'Cloud Data Synced',
            `Loaded ${sanitizedRecords.length.toLocaleString()} accounts (${sanitizedMeta?.fileName || 'Live Cloud'}).`,
            'success',
          );
        }
        return true;
      } catch {
        if (!silent) {
          showToast('Sync Failed', 'Could not fetch remote live data.', 'error');
        }
        return false;
      } finally {
        isSyncingCloudRef.current = false;
        setIsSyncingCloud(false);
      }
    },
    [persistActiveUpdatedAt, persistFullPortfolioToIDB, showToast],
  );

  // Automatic mount sync + cross-tab BroadcastChannel + visibility/focus/online listeners + 60s poll
  useEffect(() => {
    void syncFromLiveCloud(true, { background: false });

    const unsubTabs = subscribeLocalTabUpdates(() => {
      void syncFromLiveCloud(true, { background: false });
    });

    const maybeBackgroundCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastCloudCheckAtMsRef.current < 15_000) return;
      void syncFromLiveCloud(true, { background: true });
    };

    const onFocus = () => maybeBackgroundCheck();
    const onOnline = () => {
      void syncFromLiveCloud(true, { background: false });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        maybeBackgroundCheck();
      }
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);

    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void syncFromLiveCloud(true, { background: true });
      }
    }, 60_000);

    return () => {
      unsubTabs();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(pollTimer);
    };
  }, [syncFromLiveCloud]);

  // Persist lightweight settings & fallback localStorage mirrors
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {
      // Ignore
    }
  }, [isDark]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.AERS_MASTER, aersRecords);
  }, [aersRecords]);

  useEffect(() => {
    if (aersMeta) writeJsonStorageSafe(STORAGE_KEYS.AERS_META, aersMeta);
  }, [aersMeta]);

  useEffect(() => {
    if (openingBaseline) writeJsonStorageSafe(STORAGE_KEYS.OPENING_BASELINE, openingBaseline);
  }, [openingBaseline]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.SNAPSHOTS, monthlySnapshots);
  }, [monthlySnapshots]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.STAFF_ASSIGNMENTS, staffAssignments);
  }, [staffAssignments]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.UPLOAD_HISTORY, uploadHistory);
  }, [uploadHistory]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.HISTORICAL_MONTHS, uploadedHistoricalMonths);
  }, [uploadedHistoricalMonths]);

  useEffect(() => {
    if (fbIncentiveReport) writeJsonStorageSafe(STORAGE_KEYS.FB_INCENTIVE, fbIncentiveReport);
  }, [fbIncentiveReport]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.NOTIF_PREFS, notifPrefs);
  }, [notifPrefs]);

  useEffect(() => {
    writeJsonStorageSafe(STORAGE_KEYS.WEEKLY_BACKUP, weeklyBackupSchedule);
  }, [weeklyBackupSchedule]);

  // Keep IDB synchronized after secondary mutations (assignments, snapshots, FB incentive, historical months)
  useEffect(() => {
    if (!hydrationCompleteRef.current) return;
    if (aersRecordsRef.current.length === 0 && staffAssignments.length === 0 && !fbIncentiveReport) {
      return;
    }
    const timer = setTimeout(() => {
      persistFullPortfolioToIDB().catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [
    staffAssignments,
    monthlySnapshots,
    uploadHistory,
    uploadedHistoricalMonths,
    fbIncentiveReport,
    openingBaseline,
    persistFullPortfolioToIDB,
  ]);

  // Weekly automated backup check (only auto-opens for unlocked Admin & respects snooze/slot keys)
  useEffect(() => {
    const checkDue = () => {
      if (!isAdmin || weeklyBackupPromptOpen) return;
      try {
        const snoozeVal = localStorage.getItem(STORAGE_KEYS.BACKUP_SNOOZE_UNTIL);
        if (snoozeVal && Number(snoozeVal) > Date.now()) {
          return;
        }
      } catch {
        // Ignore
      }
      const status = evaluateWeeklyBackupSchedule(weeklyBackupSchedule);
      if (status.isDueNow) {
        setWeeklyBackupPromptOpen(true);
      }
    };

    const timer = setInterval(checkDue, 60_000);
    return () => clearInterval(timer);
  }, [isAdmin, weeklyBackupSchedule, weeklyBackupPromptOpen]);

  // Reusable AERS/MRP Workbook Ingestion (Header Upload, Master Lookup, Below 3, Mobile Menu)
  const processAersFile = useCallback(
    async (file: File) => {
      if (!file) return;
      isUploadingRef.current = true;
      setIsUploadingAers(true);

      try {
        const buffer = await file.arrayBuffer();
        const parsed = parseAersWorkbook(buffer, file.name);

        if (!parsed.records || parsed.records.length === 0) {
          showToast('Upload Error', 'No valid recovery records found in workbook.', 'error');
          return;
        }

        const nowIso = new Date().toISOString();
        const nextMrpMap =
          parsed.mrpMap && parsed.mrpMap.size > 0 ? parsed.mrpMap : new Map<string, MrpEnrichment>();
        const nextCompactLookup = parsed.compactAllContracts || {};
        const nextOpeningBaseline =
          parsed.excelOfficerOpeningBaseline || openingBaselineRef.current || null;

        setAersRecords(parsed.records);
        setAersMeta(parsed.metadata);
        setMrpMap(nextMrpMap);
        writeJsonStorageSafe(STORAGE_KEYS.MRP_MAP, Object.fromEntries(nextMrpMap));

        if (Object.keys(nextCompactLookup).length > 0) {
          setCompactLookup(nextCompactLookup);
          writeCompactLookupToIDB(nextCompactLookup).catch(() => {});
        }
        if (nextOpeningBaseline) {
          setOpeningBaseline(nextOpeningBaseline);
        }

        persistActiveUpdatedAt(nowIso);

        const totals = getBranchPortfolioTotals(parsed.metadata, parsed.records);
        const checkedSys = captureSystemActiveDateTime();

        const newHistoryEntry: FileUploadHistoryEntry = {
          id: `upl_${Date.now()}`,
          fileName: file.name,
          fileType: 'AERS Workbook',
          fileSizeBytes: file.size,
          uploadedAtIso: nowIso,
          systemDate: checkedSys.systemDate,
          systemTime: checkedSys.systemTime,
          systemDateTimeLabel: checkedSys.displayLabel,
          timeZone: checkedSys.timeZone,
          excelPrintedDateTime: parsed.metadata.excelPrintedDateTime,
          recordsCount: parsed.records.length,
          totalPortfolioCount: totals.totalContracts,
          nplCount: totals.closingNplCount,
          closingNplAmount: totals.totalClosingNpl,
          cloudSyncStatus: isAdmin ? 'local_only' : 'local_only',
          uploadedBy: isAdmin ? 'Admin' : 'Branch User',
        };

        const nextHistory = [newHistoryEntry, ...uploadHistoryRef.current].slice(0, 200);
        setUploadHistory(nextHistory);

        await persistFullPortfolioToIDB({
          aersRecords: parsed.records,
          aersMeta: parsed.metadata,
          mrpMap: nextMrpMap,
          compactLookup: nextCompactLookup,
          openingBaseline: nextOpeningBaseline,
          uploadHistory: nextHistory,
          updatedAt: nowIso,
          updatedBy: isAdmin ? 'Admin' : 'Branch User',
          source: 'local_upload',
        }).catch(() => {});

        notifyLocalTabsOfUpdate(nowIso);

        if (isAdmin) {
          publishLiveCloudData({
            aersRecords: parsed.records,
            aersMeta: parsed.metadata,
            mrpMap: Object.fromEntries(nextMrpMap),
            compactLookup: nextCompactLookup,
            openingBaseline: nextOpeningBaseline,
            updatedAt: nowIso,
            updatedBy: 'Admin',
            trackedContracts: [],
            monthlySnapshots: monthlySnapshotsRef.current,
            staffAssignments: staffAssignmentsRef.current,
            uploadHistory: nextHistory,
            historicalMonths: uploadedHistoricalMonthsRef.current,
            fbIncentiveReport: fbIncentiveReportRef.current,
          })
            .then((res) => {
              const synced = res.savedToServer || res.syncedToGithub;
              if (synced) {
                setUploadHistory((prev) =>
                  prev.map((h) =>
                    h.id === newHistoryEntry.id
                      ? { ...h, cloudSyncStatus: 'published_live' }
                      : h,
                  ),
                );
                setLastCloudSyncAt(captureSystemActiveDateTime().displayLabel);
              }
            })
            .catch(() => {
              setUploadHistory((prev) =>
                prev.map((h) =>
                  h.id === newHistoryEntry.id ? { ...h, cloudSyncStatus: 'sync_failed' } : h,
                ),
              );
            });
        }

        showToast(
          'AERS & MRP Workbook Loaded',
          `Successfully indexed ${parsed.records.length.toLocaleString()} accounts (${file.name}).`,
          'success',
        );
        setAnimKey((k) => k + 1);
      } catch (err) {
        showToast(
          'Parse Failed',
          err instanceof Error ? err.message : 'Invalid workbook file format.',
          'error',
        );
      } finally {
        isUploadingRef.current = false;
        setIsUploadingAers(false);
      }
    },
    [isAdmin, persistActiveUpdatedAt, persistFullPortfolioToIDB, showToast],
  );

  const handleAersFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processAersFile(file);
    }
    e.target.value = '';
  };

  // Manual Cloud / GitHub Publish (Admin Mode)
  const forcePublishNow = useCallback(async () => {
    if (!isAdmin) {
      setAdminModalOpen(true);
      showToast('Admin Required', 'Unlock Admin Mode to publish live data to GitHub.', 'info');
      return;
    }
    if (aersRecordsRef.current.length === 0) {
      showToast('Nothing to Publish', 'Upload an AERS / MRP workbook first.', 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const sys = captureSystemActiveDateTime();
    const totals = getBranchPortfolioTotals(aersMetaRef.current, aersRecordsRef.current);

    const publishEntry: FileUploadHistoryEntry = {
      id: `pub_${Date.now()}`,
      fileName: aersMetaRef.current?.fileName || 'Live Portfolio Sync',
      fileType: 'Manual Live Publish',
      uploadedAtIso: nowIso,
      systemDate: sys.systemDate,
      systemTime: sys.systemTime,
      systemDateTimeLabel: sys.displayLabel,
      timeZone: sys.timeZone,
      excelPrintedDateTime: aersMetaRef.current?.excelPrintedDateTime,
      recordsCount: aersRecordsRef.current.length,
      totalPortfolioCount: totals.totalContracts,
      nplCount: totals.closingNplCount,
      closingNplAmount: totals.totalClosingNpl,
      cloudSyncStatus: 'published_live',
      uploadedBy: 'Admin',
    };

    const nextHistory = [publishEntry, ...uploadHistoryRef.current].slice(0, 200);

    try {
      const res = await publishLiveCloudData({
        aersRecords: aersRecordsRef.current,
        aersMeta: aersMetaRef.current,
        mrpMap: Object.fromEntries(mrpMapRef.current),
        compactLookup: compactLookupRef.current,
        openingBaseline: openingBaselineRef.current,
        updatedAt: nowIso,
        updatedBy: 'Admin',
        trackedContracts: [],
        monthlySnapshots: monthlySnapshotsRef.current,
        staffAssignments: staffAssignmentsRef.current,
        uploadHistory: nextHistory,
        historicalMonths: uploadedHistoricalMonthsRef.current,
        fbIncentiveReport: fbIncentiveReportRef.current,
      });

      persistActiveUpdatedAt(nowIso);
      setUploadHistory(nextHistory);
      setLastCloudSyncAt(sys.displayLabel);
      await persistFullPortfolioToIDB({
        uploadHistory: nextHistory,
        updatedAt: nowIso,
        updatedBy: 'Admin',
      }).catch(() => {});

      const where = [
        res.savedToServer ? 'Local Server' : null,
        res.syncedToGithub ? 'GitHub Live Repo' : null,
      ]
        .filter(Boolean)
        .join(' & ');

      showToast(
        'Live Sync Published',
        `Published ${aersRecordsRef.current.length.toLocaleString()} accounts to ${where || 'Cloud'}.`,
        'success',
      );
    } catch (err) {
      const failEntry: FileUploadHistoryEntry = {
        ...publishEntry,
        cloudSyncStatus: 'sync_failed',
      };
      setUploadHistory((prev) => [failEntry, ...prev].slice(0, 200));
      showToast(
        'Publish Failed',
        err instanceof Error ? err.message : 'Unable to push live data.',
        'error',
      );
    }
  }, [isAdmin, persistActiveUpdatedAt, persistFullPortfolioToIDB, showToast]);

  // JSON Backup Export & Restore
  const handleExportBackup = useCallback(
    (isWeeklyAuto = false) => {
      const nowIso = new Date().toISOString();
      const sys = captureSystemActiveDateTime();
      const slot = evaluateWeeklyBackupSchedule(weeklyBackupSchedule);
      const payload = {
        version: 'wg_pulse_backup_v2',
        exportedAt: nowIso,
        aersRecords: aersRecordsRef.current,
        aersMeta: aersMetaRef.current,
        mrpMap: Object.fromEntries(mrpMapRef.current),
        compactLookup: compactLookupRef.current,
        openingBaseline: openingBaselineRef.current,
        monthlySnapshots: monthlySnapshotsRef.current,
        staffAssignments: staffAssignmentsRef.current,
        uploadHistory: uploadHistoryRef.current,
        historicalMonths: uploadedHistoricalMonthsRef.current,
        fbIncentiveReport: fbIncentiveReportRef.current,
        weeklyBackupSchedule,
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = isWeeklyAuto
        ? `WG_Pulse_Weekly_Backup_${getTodayISO()}.json`
        : `WG_Pulse_Backup_${getTodayISO()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      try {
        localStorage.removeItem(STORAGE_KEYS.BACKUP_SNOOZE_UNTIL);
      } catch {
        // Ignore
      }
      setWeeklyBackupSchedule((prev) => ({
        ...prev,
        lastBackupAtIso: nowIso,
        lastBackupDisplay: sys.displayLabel,
        lastPromptedSlotKey: slot.currentSlotKey,
        snoozedUntilIso: undefined,
      }));
      showToast('Backup Downloaded', `Saved ${link.download} to your device.`, 'success');
    },
    [weeklyBackupSchedule, showToast],
  );

  const handleRestoreBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (!isPlainObject(parsed)) {
          showToast('Invalid Backup', 'Selected file is not a valid WG Pulse JSON backup.', 'error');
          return;
        }

        const nowIso = new Date().toISOString();
        const nextRecords = Array.isArray(parsed.aersRecords)
          ? sanitizeAersList(parsed.aersRecords, 'backup:aersRecords')
          : aersRecordsRef.current;
        const nextMeta = isPlainObject(parsed.aersMeta)
          ? (parsed.aersMeta as unknown as AersMetadata)
          : aersMetaRef.current;
        const nextMrp = isPlainObject(parsed.mrpMap)
          ? sanitizeMrpMap(parsed.mrpMap, 'backup:mrpMap')
          : mrpMapRef.current;
        const nextLookup = isPlainObject(parsed.compactLookup)
          ? (parsed.compactLookup as Record<string, CompactContractSnapshot>)
          : compactLookupRef.current;
        const nextBaseline =
          parsed.openingBaseline !== undefined
            ? sanitizeOpeningBaseline(parsed.openingBaseline, 'backup:openingBaseline')
            : openingBaselineRef.current;
        const nextSnapshots = Array.isArray(parsed.monthlySnapshots)
          ? sanitizeSnapshotsList(parsed.monthlySnapshots, 'backup:snapshots')
          : monthlySnapshotsRef.current;
        const nextAssignments = Array.isArray(parsed.staffAssignments)
          ? sanitizeStaffAssignments(parsed.staffAssignments, 'backup:assignments')
          : staffAssignmentsRef.current;
        const nextHistorical = Array.isArray(parsed.historicalMonths)
          ? (parsed.historicalMonths as HistoricalMonthDataset[])
          : uploadedHistoricalMonthsRef.current;
        const nextFb =
          isPlainObject(parsed.fbIncentiveReport) && Array.isArray(parsed.fbIncentiveReport.sheets)
            ? (parsed.fbIncentiveReport as unknown as FbIncentiveReportDataset)
            : fbIncentiveReportRef.current;

        const sys = captureSystemActiveDateTime();
        const totals = getBranchPortfolioTotals(nextMeta, nextRecords);
        const restoreEntry: FileUploadHistoryEntry = {
          id: `rst_${Date.now()}`,
          fileName: file.name,
          fileType: 'JSON Backup Restore',
          fileSizeBytes: file.size,
          uploadedAtIso: nowIso,
          systemDate: sys.systemDate,
          systemTime: sys.systemTime,
          systemDateTimeLabel: sys.displayLabel,
          timeZone: sys.timeZone,
          excelPrintedDateTime: nextMeta?.excelPrintedDateTime,
          recordsCount: nextRecords.length,
          totalPortfolioCount: totals.totalContracts,
          nplCount: totals.closingNplCount,
          closingNplAmount: totals.totalClosingNpl,
          cloudSyncStatus: 'local_only',
          uploadedBy: isAdmin ? 'Admin' : 'Branch User',
        };
        const existingHist = Array.isArray(parsed.uploadHistory)
          ? sanitizeUploadHistoryList(parsed.uploadHistory)
          : uploadHistoryRef.current;
        const nextHistory = [restoreEntry, ...existingHist].slice(0, 200);

        setAersRecords(nextRecords);
        setAersMeta(nextMeta);
        setMrpMap(nextMrp);
        setCompactLookup(nextLookup);
        setOpeningBaseline(nextBaseline);
        setMonthlySnapshots(nextSnapshots);
        setStaffAssignments(nextAssignments);
        setUploadedHistoricalMonths(nextHistorical);
        setFbIncentiveReport(nextFb);
        setUploadHistory(nextHistory);

        const restoredAt =
          typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim()
            ? parsed.exportedAt
            : nowIso;
        persistActiveUpdatedAt(restoredAt);

        await persistFullPortfolioToIDB({
          aersRecords: nextRecords,
          aersMeta: nextMeta,
          mrpMap: nextMrp,
          compactLookup: nextLookup,
          openingBaseline: nextBaseline,
          monthlySnapshots: nextSnapshots,
          staffAssignments: nextAssignments,
          uploadHistory: nextHistory,
          historicalMonths: nextHistorical,
          fbIncentiveReport: nextFb,
          updatedAt: restoredAt,
          updatedBy: isAdmin ? 'Admin' : 'Branch User',
          source: 'backup_restore',
        }).catch(() => {});

        setAnimKey((k) => k + 1);
        showToast(
          'Backup Restored',
          `Restored ${nextRecords.length.toLocaleString()} accounts & ${nextAssignments.length} assignments from ${file.name}.`,
          'success',
        );
      } catch (err) {
        showToast(
          'Restore Failed',
          err instanceof Error ? err.message : 'Could not parse JSON backup file.',
          'error',
        );
      }
    },
    [isAdmin, persistActiveUpdatedAt, persistFullPortfolioToIDB, showToast],
  );

  // Officer filter options built dynamically from BM snapshot & AERS records
  const officerOptions = useMemo(() => {
    const names = new Set<string>();
    const bm = aersMeta?.bmBranchSnapshot;
    if (bm) {
      for (const o of [...(bm.roPerformance || []), ...(bm.moPerformance || [])]) {
        if (o.officer && o.officer.trim()) names.add(o.officer.trim());
      }
    }
    for (const r of aersRecords) {
      const off = getOfficerByOfficeType(r);
      if (off && off.trim() && off !== 'Unassigned') names.add(off.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [aersMeta, aersRecords]);

  const filteredAersRecords = useMemo(() => {
    if (selectedOfficer === 'ALL') return aersRecords;
    const target = selectedOfficer.trim().toLowerCase();
    return aersRecords.filter((r) => getOfficerByOfficeType(r).trim().toLowerCase() === target);
  }, [aersRecords, selectedOfficer]);

  const branchTotals = useMemo(() => {
    return getBranchPortfolioTotals(aersMeta, aersRecords, selectedOfficer);
  }, [aersMeta, aersRecords, selectedOfficer]);

  const borderlineCount = useMemo(
    () =>
      filteredAersRecords.filter((r) =>
        isBorderlineNplAccount(r, mrpMap.get(r.contractNo.trim().toUpperCase())),
      ).length,
    [filteredAersRecords, mrpMap],
  );

  const handleSetCurrentAsOpening = useCallback(() => {
    if (aersRecords.length === 0) {
      showToast('No AERS Loaded', 'Upload an AERS workbook before setting opening baseline.', 'info');
      return;
    }
    const baseline = buildOpeningOfficerBaseline(
      aersRecords,
      aersMeta?.printedDateTime || captureSystemActiveDateTime().displayLabel,
    );
    setOpeningBaseline(baseline);
    showToast('Opening Baseline Locked', 'Saved current officer opening figures.', 'success');
  }, [aersRecords, aersMeta, showToast]);

  const handleLogTodaySnapshot = useCallback(() => {
    if (!aersMeta || aersRecords.length === 0) {
      showToast('No Data', 'Load an AERS workbook before logging a snapshot.', 'info');
      return;
    }
    const snap = buildDailyAersSnapshot(
      aersRecords,
      aersMeta,
      staffAssignments,
      compactLookup,
    );
    setMonthlySnapshots((prev) => {
      const filtered = prev.filter((s) => s.id !== snap.id && s.snapshotDate !== snap.snapshotDate);
      return [snap, ...filtered];
    });
    showToast('Snapshot Logged', `Saved ${snap.label} snapshot (${snap.ratio90Pct}% 90-Ratio).`, 'success');
  }, [aersRecords, aersMeta, staffAssignments, compactLookup, showToast]);

  const handleImportHistoricalMonths = useCallback(
    (months: HistoricalMonthDataset[], fileName: string) => {
      setUploadedHistoricalMonths((prev) => {
        const byKey = new Map<string, HistoricalMonthDataset>();
        for (const m of prev) byKey.set(m.monthKey, m);
        for (const m of months) byKey.set(m.monthKey, m);
        return Array.from(byKey.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
      });
      showToast(
        'Historical Months Imported',
        `Merged ${months.length} month(s) from ${fileName}.`,
        'success',
      );
    },
    [showToast],
  );

  const handleUpdateFbCustomMapping = useCallback(
    (sheetName: string, mapping: FbIncentiveColumnMapping) => {
      setFbIncentiveReport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          customMappings: {
            ...(prev.customMappings || {}),
            [sheetName]: mapping,
          },
        };
      });
    },
    [],
  );

  const navTabs: {
    id: NavSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = useMemo(
    () => [
      { id: 'overview', label: t('navOverview'), shortLabel: 'Home', icon: BarChart3 },
      {
        id: 'assign_user',
        label: t('navAssignUser'),
        shortLabel: 'Assign',
        icon: Briefcase,
        count: staffAssignments.length,
      },
      { id: 'below_one', label: t('navBelowOne'), shortLabel: 'Below 1', icon: Scale },
      { id: 'below_three', label: t('navBelowThree'), shortLabel: 'Below 3', icon: Banknote },
      {
        id: 'borderline',
        label: t('navBorderline'),
        shortLabel: 'Border',
        icon: Building2,
        count: borderlineCount,
      },
      { id: 'worst', label: t('navWorst'), shortLabel: 'Worst', icon: Flame },
      { id: 'product_history', label: t('navProductHistory'), shortLabel: 'Apr-Now', icon: CalendarRange },
      { id: 'alerts', label: t('navAlerts'), shortLabel: 'Alerts', icon: Bell },
      { id: 'rewards', label: t('navRewards'), shortLabel: 'XP', icon: Trophy },
      { id: 'fb_incentive', label: t('navFbIncentive'), shortLabel: 'FB Inc.', icon: BadgeDollarSign },
      { id: 'tools', label: t('navTools'), shortLabel: 'Analytics', icon: PieChart },
      { id: 'settings', label: t('navSettings'), shortLabel: 'Settings', icon: Database },
    ],
    [t, staffAssignments.length, borderlineCount],
  );

  const mobilePrimaryItems: MobileNavItem[] = useMemo(
    () =>
      navTabs
        .filter((item) =>
          (['overview', 'below_three', 'borderline', 'assign_user'] as NavSection[]).includes(
            item.id,
          ),
        )
        .map((item) => {
          const Icon = item.icon;
          return {
            id: item.id,
            label: item.label,
            shortLabel: item.shortLabel,
            icon: <Icon className="w-5 h-5" />,
            badge: item.count,
          };
        }),
    [navTabs],
  );

  const mobileSecondaryItems: MobileNavItem[] = useMemo(
    () =>
      navTabs
        .filter(
          (item) =>
            !(['overview', 'below_three', 'borderline', 'assign_user'] as NavSection[]).includes(
              item.id,
            ),
        )
        .map((item) => {
          const Icon = item.icon;
          return {
            id: item.id,
            label: item.label,
            shortLabel: item.shortLabel,
            icon: <Icon className="w-4 h-4" />,
            badge: item.count,
          };
        }),
    [navTabs],
  );

  return (
    <div
      className={`min-h-screen pb-24 lg:pb-10 ${isDark ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'} font-sans antialiased selection:bg-rose-500 selection:text-white`}
    >
      <UniversalSnapshotManager
        mode={snapshotMode}
        hoverQuickBarEnabled={hoverSnapEnabled}
        isDark={isDark}
        onChangeMode={setSnapshotMode}
        onNotify={showToast}
      />

      {toast && (
        <div className="fixed bottom-24 lg:bottom-5 right-5 z-50 max-w-md">
          <div
            className={`p-4 rounded-2xl shadow-2xl border flex items-start gap-3 backdrop-blur-md ${
              toast.tone === 'success'
                ? 'bg-emerald-900/95 text-emerald-100 border-emerald-700'
                : toast.tone === 'error'
                  ? 'bg-rose-900/95 text-rose-100 border-rose-700'
                  : 'bg-slate-900/95 text-slate-100 border-slate-700'
            }`}
          >
            <div className="flex-1">
              <h4 className="font-bold text-sm">{toast.title}</h4>
              <p className="text-xs opacity-90 mt-0.5">{toast.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {adminModalOpen && (
        <AdminLoginModal
          isOpen={adminModalOpen}
          isAdminAuthenticated={isAdmin}
          onClose={() => setAdminModalOpen(false)}
          onLoginSuccess={(token: string) => {
            setAdminToken(token);
            setAdminModalOpen(false);
            showToast('Admin Mode Active', 'You have full administrative privileges.', 'success');
          }}
          onLogoutAdmin={() => setAdminToken(null)}
          onForcePublishNow={forcePublishNow}
          onConfirmReset={async () => {
            setAersRecords([]);
            setAersMeta(null);
            setMrpMap(new Map());
            setCompactLookup({});
            setOpeningBaseline(null);
            setMonthlySnapshots([]);
            setStaffAssignments([]);
            setUploadHistory([]);
            setUploadedHistoricalMonths([]);
            setFbIncentiveReport(null);
            activeUpdatedAtMsRef.current = 0;
            try {
              Object.values(STORAGE_KEYS).forEach((k) => {
                if (k !== STORAGE_KEYS.THEME) localStorage.removeItem(k);
              });
            } catch {
              // Ignore
            }
            await clearActivePortfolioIDB().catch(() => {});
            showToast('All Data Reset', 'Local storage and IndexedDB cache cleared.', 'info');
          }}
        />
      )}

      {weeklyBackupPromptOpen && (
        <WeeklyBackupPromptModal
          isOpen={weeklyBackupPromptOpen}
          schedule={weeklyBackupSchedule}
          aersCount={aersRecords.length}
          snapshotsCount={monthlySnapshots.length}
          staffAssignmentsCount={staffAssignments.length}
          uploadHistoryCount={uploadHistory.length}
          onConfirmDownload={() => {
            handleExportBackup(true);
            setWeeklyBackupPromptOpen(false);
          }}
          onSnoozeTwoHours={() => {
            const untilIso = new Date(Date.now() + 7200_000).toISOString();
            try {
              localStorage.setItem(
                STORAGE_KEYS.BACKUP_SNOOZE_UNTIL,
                String(Date.now() + 7200_000),
              );
            } catch {
              // Ignore
            }
            setWeeklyBackupSchedule((prev) => ({
              ...prev,
              snoozedUntilIso: untilIso,
            }));
            setWeeklyBackupPromptOpen(false);
          }}
          onSkipThisWeek={() => {
            const slot = evaluateWeeklyBackupSchedule(weeklyBackupSchedule);
            try {
              localStorage.setItem(
                STORAGE_KEYS.BACKUP_SNOOZE_UNTIL,
                String(Date.now() + 86400_000 * 7),
              );
            } catch {
              // Ignore
            }
            setWeeklyBackupSchedule((prev) => ({
              ...prev,
              lastPromptedSlotKey: slot.currentSlotKey,
              snoozedUntilIso: undefined,
            }));
            setWeeklyBackupPromptOpen(false);
          }}
        />
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-500/20 text-white font-black text-lg overflow-hidden shrink-0">
              <img
                src={COMPANY_LOGO_URL}
                alt="WG Pulse"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-black text-base tracking-tight truncate">WG PULSE</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 shrink-0">
                  RECOVERY
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
                {t('brandSubtitle')}
              </p>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Officer Filter:
            </span>
            <select
              value={selectedOfficer}
              onChange={(e) => setSelectedOfficer(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer max-w-[180px]"
            >
              <option value="ALL">All Branch Officers</option>
              {officerOptions.map((off) => (
                <option key={off} value={off}>
                  {off}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => setSnapshotMode((m) => (m === 'pick' ? 'off' : 'pick'))}
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                snapshotMode !== 'off'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Capture Section PNG / PDF / Excel"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{snapshotMode === 'pick' ? t('pickingSection') : t('snapExport')}</span>
            </button>

            <button
              type="button"
              onClick={() => void syncFromLiveCloud(false, { background: false, force: true })}
              disabled={isSyncingCloud}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              title="Sync Latest Cloud Data"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin text-rose-500' : ''}`}
              />
              <span>{isSyncingCloud ? t('syncing') : 'Sync Live'}</span>
            </button>

            <label className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/20 cursor-pointer transition">
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploadingAers ? 'Indexing...' : t('uploadAers')}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleAersFileInputChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => setIsDark(!isDark)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              title="Toggle Theme"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {isAdmin ? (
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{t('adminActive')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold transition"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{t('adminLogin')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Navigation Tabs */}
      <nav className="hidden lg:block bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-16 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto py-2.5 no-scrollbar">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeNav === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveNav(tab.id)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition shrink-0 ${
                  active
                    ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {isHydratingCache && aersRecords.length === 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
            <RefreshCw className="w-4 h-4 animate-spin text-rose-600" />
            <span>Loading cached AERS &amp; MRP portfolio...</span>
          </div>
        )}

        {activeNav === 'overview' && (
          <div className="space-y-6">
            <KpiStrip
              aersRecords={filteredAersRecords}
              aersMeta={aersMeta}
              mrpMap={mrpMap}
              isFilteredOfficer={selectedOfficer !== 'ALL'}
              selectedOfficer={selectedOfficer}
              animKey={animKey}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className="font-black text-base">
                      Daily Age Evaluation &amp; Borderline Risk Engine
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Age buckets, next-month borderline exposure, and BM-reconciled Opening vs.
                      Closing NPL per officer update automatically from your daily AERS report.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSetCurrentAsOpening}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Set Opening Baseline</span>
                  </button>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Opening NPL</span>
                    <p className="font-bold text-sm">
                      {branchTotals.openingNplCount} accts · Rs.{' '}
                      {branchTotals.totalOpNpl.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Closing NPL</span>
                    <p className="font-bold text-sm text-rose-600 dark:text-rose-400">
                      {branchTotals.closingNplCount} accts · Rs.{' '}
                      {branchTotals.totalClosingNpl.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Report Timestamp</span>
                    <p className="font-bold text-xs">
                      {aersMeta?.printedDateTime ||
                        aersMeta?.excelPrintedDateTime ||
                        aersMeta?.systemDate ||
                        'Live Index Active'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h3 className="font-black text-base mb-1">Recovery Strategy Hub</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    Targeted collection support, staff follow-up monitoring, and XP reward
                    leaderboards.
                  </p>
                  <div className="rounded-xl overflow-hidden mb-4 border border-slate-200 dark:border-slate-700">
                    <img
                      src={strategyHeroImg}
                      alt="Strategy"
                      className="w-full h-32 object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav('assign_user')}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition"
                >
                  Open Assign User Follow-Up
                </button>
              </div>
            </div>

            <TrendsEvaluationPanel
              aersRecords={filteredAersRecords}
              aersMeta={aersMeta}
              mrpMap={mrpMap}
              openingBaseline={openingBaseline}
              isDark={isDark}
              onSetCurrentAsOpening={handleSetCurrentAsOpening}
              onOpenWorstRadar={() => setActiveNav('worst')}
              onOpenBorderlineCards={() => setActiveNav('borderline')}
            />
          </div>
        )}

        {activeNav === 'assign_user' && (
          <StaffFollowUpMonitorPanel
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            compactLookup={compactLookup}
            mrpMap={mrpMap}
            assignments={staffAssignments}
            monthlySnapshots={monthlySnapshots}
            isAdmin={isAdmin}
            isDark={isDark}
            onLogTodaySnapshot={handleLogTodaySnapshot}
            onAssignBulk={(newAssignments) => {
              setStaffAssignments((prev) => [...prev, ...newAssignments]);
            }}
            onRemoveAssignment={(staffName, monthKey, contractNo) => {
              setStaffAssignments((prev) =>
                prev.filter(
                  (a) =>
                    !(
                      a.contractNo === contractNo &&
                      a.staffName === staffName &&
                      a.monthKey === monthKey
                    ),
                ),
              );
            }}
            onClearStaffMonth={(staffName, monthKey) => {
              setStaffAssignments((prev) =>
                prev.filter((a) => !(a.staffName === staffName && a.monthKey === monthKey)),
              );
            }}
          />
        )}

        {activeNav === 'below_one' && (
          <BelowOneRatioPanel
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            compactLookup={compactLookup}
            mrpMap={mrpMap}
          />
        )}

        {activeNav === 'below_three' && (
          <BelowThreeCollectionPanel
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            mrpMap={mrpMap}
            isDark={isDark}
            isAdmin={isAdmin}
            onUploadWorkbook={(file) => void processAersFile(file)}
          />
        )}

        {activeNav === 'borderline' && (
          <NextMonthBorderlineCardsPanel
            aersRecords={filteredAersRecords}
            mrpMap={mrpMap}
          />
        )}

        {activeNav === 'worst' && (
          <WorstCasePanel
            aersRecords={filteredAersRecords}
            mrpMap={mrpMap}
          />
        )}

        {activeNav === 'product_history' && (
          <div className="space-y-6">
            <MonthlyProductPerformancePanel
              aersRecords={aersRecords}
              aersMeta={aersMeta}
              compactLookup={compactLookup}
              monthlySnapshots={monthlySnapshots}
              uploadedHistoricalMonths={uploadedHistoricalMonths}
              isDark={isDark}
              isAdmin={isAdmin}
              onImportHistoricalMonths={handleImportHistoricalMonths}
              onNotify={showToast}
            />
          </div>
        )}

        {activeNav === 'alerts' && (
          <AlertsNotificationsPanel
            aersRecords={filteredAersRecords}
            mrpMap={mrpMap}
            prefs={notifPrefs}
            permissionState={permissionState}
            onUpdatePrefs={(p) => setNotifPrefs(p)}
            onRequestPermission={() => {
              if (typeof window === 'undefined' || !('Notification' in window)) {
                setPermissionState('unsupported');
                return;
              }
              Notification.requestPermission()
                .then((res) => setPermissionState(res))
                .catch(() => {});
            }}
            onTestPopup={() => {
              if (notifPrefs.soundEnabled) playAlertChime();
              showToast(
                'Recovery Alert Check',
                `${borderlineCount} borderline accounts currently require follow-up.`,
                'info',
              );
            }}
          />
        )}

        {activeNav === 'rewards' && (
          <XpRewardsHubPanel
            staffAssignments={staffAssignments}
            aersRecords={aersRecords}
            compactLookup={compactLookup}
            mrpMap={mrpMap}
            aersMeta={aersMeta}
          />
        )}

        {activeNav === 'fb_incentive' && (
          <FbIncentivePanel
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            fbReport={fbIncentiveReport}
            isAdmin={isAdmin}
            isDark={isDark}
            onUploadFbReport={(rep) => setFbIncentiveReport(rep)}
            onUpdateCustomMapping={handleUpdateFbCustomMapping}
            onClearFbReport={() => setFbIncentiveReport(null)}
          />
        )}

        {activeNav === 'tools' && (
          <div className="space-y-6">
            <AnalyticsAllInOneReportBar
              aersRecords={aersRecords}
              aersMeta={aersMeta}
              mrpMap={mrpMap}
              monthlySnapshots={monthlySnapshots}
              onNotify={showToast}
            />
            <OfficeTypeBreakdownPanel aersRecords={aersRecords} aersMeta={aersMeta} />
            <BmPortfolioAnalyticsPanel
              aersRecords={aersRecords}
              aersMeta={aersMeta}
              mrpMap={mrpMap}
              compactLookup={compactLookup}
              monthlySnapshots={monthlySnapshots}
              isDark={isDark}
            />
            <AnalyticsCharts
              aersRecords={aersRecords}
              aersMeta={aersMeta}
              snapshots={monthlySnapshots}
              isDark={isDark}
              animKey={animKey}
              onAddSnapshot={(snap) =>
                setMonthlySnapshots((prev) => [snap, ...prev.filter((s) => s.id !== snap.id)])
              }
              onUpdateSnapshot={(snap) =>
                setMonthlySnapshots((prev) => prev.map((s) => (s.id === snap.id ? snap : s)))
              }
              onDeleteSnapshot={(id) =>
                setMonthlySnapshots((prev) => prev.filter((s) => s.id !== id))
              }
            />
          </div>
        )}

        {activeNav === 'settings' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              {[
                { id: 'lookup', label: 'Master Lookup & Admin' },
                { id: 'history', label: 'Upload History' },
                { id: 'backup', label: 'Backup & Restore' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSettingsSubTab(sub.id as 'lookup' | 'history' | 'backup')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    settingsSubTab === sub.id
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {settingsSubTab === 'lookup' && (
              <AersLookupPanel
                aersRecords={aersRecords}
                aersMeta={aersMeta}
                mrpMap={mrpMap}
                isUploading={isUploadingAers}
                onUploadAersFile={(file) => void processAersFile(file)}
              />
            )}

            {settingsSubTab === 'history' && (
              <UploadHistoryPanel
                uploadHistory={uploadHistory}
                aersMeta={aersMeta}
                isAdmin={isAdmin}
                isSyncingCloud={isSyncingCloud}
                lastCloudSyncAt={lastCloudSyncAt}
                onSyncLiveNow={() =>
                  void syncFromLiveCloud(false, { background: false, force: true })
                }
                onForcePublishNow={forcePublishNow}
                onOpenAdminModal={() => setAdminModalOpen(true)}
                onClearHistory={() => setUploadHistory([])}
              />
            )}

            {settingsSubTab === 'backup' && (
              <BackupSettingsPanel
                staffAssignmentsCount={staffAssignments.length}
                snapshotsCount={monthlySnapshots.length}
                uploadHistoryCount={uploadHistory.length}
                aersMeta={aersMeta}
                isAdminAuthenticated={isAdmin}
                weeklySchedule={weeklyBackupSchedule}
                onUpdateWeeklySchedule={(s: WeeklyBackupSchedule) => setWeeklyBackupSchedule(s)}
                onTriggerWeeklyBackupPromptNow={() => setWeeklyBackupPromptOpen(true)}
                onOpenAdminModal={() => setAdminModalOpen(true)}
                onExportBackup={() => handleExportBackup(false)}
                onRestoreBackup={(file: File) => void handleRestoreBackup(file)}
              />
            )}
          </div>
        )}
      </main>

      <MobileNavigationShell
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        primaryNavItems={mobilePrimaryItems}
        secondaryNavItems={mobileSecondaryItems}
        menuOpen={mobileMenuOpen}
        onOpenMenu={() => setMobileMenuOpen(true)}
        onCloseMenu={() => setMobileMenuOpen(false)}
        isDark={isDark}
        onToggleDark={() => setIsDark(!isDark)}
        isAdmin={isAdmin}
        isSyncingCloud={isSyncingCloud}
        onSyncLive={() => void syncFromLiveCloud(false, { background: false, force: true })}
        onOpenAdminModal={() => setAdminModalOpen(true)}
        onUploadAersFile={(file) => void processAersFile(file)}
        onStartSnapPick={() => setSnapshotMode('pick')}
        borderlineBadge={borderlineCount}
        assignBadge={staffAssignments.length}
        labels={{
          overview: t('navOverview'),
          belowThree: t('navBelowThree'),
          borderline: t('navBorderline'),
          assign: t('navAssignUser'),
          menu: 'Menu',
          adminActive: t('adminActive'),
          adminLogin: t('adminLogin'),
          uploadAers: t('uploadAers'),
          refreshLive: t('refreshLive'),
          snapExport: t('snapExport'),
        }}
      />
    </div>
  );
}