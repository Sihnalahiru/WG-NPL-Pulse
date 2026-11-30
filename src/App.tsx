import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeDollarSign,
  Banknote,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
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
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { BackupSettingsPanel } from './components/BackupSettingsPanel';
import { BelowOneRatioPanel } from './components/BelowOneRatioPanel';
import { BelowThreeCollectionPanel } from './components/BelowThreeCollectionPanel';
import { NextMonthBorderlineCardsPanel } from './components/NextMonthBorderlineCardsPanel';
import { FbIncentivePanel } from './components/FbIncentivePanel';
import strategyHeroImg from './assets/images/finance_strategy_hero_1795684833730.jpg';
import { KpiStrip } from './components/KpiStrip';
import { StaffFollowUpMonitorPanel } from './components/StaffFollowUpMonitorPanel';
import { UploadHistoryPanel } from './components/UploadHistoryPanel';
import { WeeklyBackupPromptModal } from './components/WeeklyBackupPromptModal';
import { WorstCasePanel } from './components/WorstCasePanel';
import { XpRewardsHubPanel } from './components/XpRewardsHubPanel';
import { useLanguage } from './contexts/LanguageContext';
import type {
  AersMetadata,
  AersRecord,
  CompactContractSnapshot,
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
  captureSystemActiveDateTime,
  getBranchPortfolioTotals,
  parseAersWorkbook,
} from './utils/recoveryEngine';
import {
  fetchLiveCloudData,
  publishLiveCloudData,
  readActivePortfolioFromIDB,
  readCompactLookupFromIDB,
  setSessionAdminToken,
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
};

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
        paymentPattern: Array.isArray(v.paymentPattern) ? (v.paymentPattern as any[]) : [],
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
  const result: FileUploadHistoryEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    result.push({
      id: String(item.id || `upl_${result.length}`),
      fileName: String(item.fileName || 'Uploaded File'),
      fileType: validTypes.has(String(item.fileType)) ? (item.fileType as any) : 'AERS Workbook',
      fileSizeBytes: typeof item.fileSizeBytes === 'number' ? item.fileSizeBytes : undefined,
      uploadedAtIso: String(item.uploadedAtIso || ''),
      systemDate: String(item.systemDate || ''),
      systemTime: String(item.systemTime || ''),
      systemDateTimeLabel: String(item.systemDateTimeLabel || ''),
      timeZone: String(item.timeZone || 'Local'),
      excelPrintedDateTime: typeof item.excelPrintedDateTime === 'string' ? item.excelPrintedDateTime : undefined,
      recordsCount: Number(item.recordsCount || 0),
      totalPortfolioCount: typeof item.totalPortfolioCount === 'number' ? item.totalPortfolioCount : undefined,
      nplCount: typeof item.nplCount === 'number' ? item.nplCount : undefined,
      closingNplAmount: typeof item.closingNplAmount === 'number' ? item.closingNplAmount : undefined,
      snapshotAction: typeof item.snapshotAction === 'string' ? item.snapshotAction : undefined,
      cloudSyncStatus: 'local_only',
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
  const compactLookupRef = useRef<Record<string, CompactContractSnapshot>>({});
  useEffect(() => {
    compactLookupRef.current = compactLookup;
  }, [compactLookup]);

  const isUploadingRef = useRef(false);
  const lastLocalUploadMutationRef = useRef<number>(0);

  const [selectedOfficer, setSelectedOfficer] = useState<string>('ALL');
  const [animKey, setAnimKey] = useState(0);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAdmin = Boolean(adminToken);

  useEffect(() => {
    setSessionAdminToken(adminToken);
  }, [adminToken]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cachedPortfolio = await readActivePortfolioFromIDB();
        if (cancelled) return;
        if (
          cachedPortfolio &&
          aersRecords.length === 0 &&
          !isUploadingRef.current &&
          lastLocalUploadMutationRef.current === 0
        ) {
          if (Array.isArray(cachedPortfolio.aersRecords) && cachedPortfolio.aersRecords.length > 0) {
            setAersRecords(sanitizeAersList(cachedPortfolio.aersRecords));
          }
          if (isPlainObject(cachedPortfolio.mrpMap)) {
            setMrpMap(sanitizeMrpMap(cachedPortfolio.mrpMap));
          }
          if (isPlainObject(cachedPortfolio.compactLookup)) {
            setCompactLookup(cachedPortfolio.compactLookup);
          }
          if (cachedPortfolio.aersMeta) {
            setAersMeta(cachedPortfolio.aersMeta);
          }
          if (cachedPortfolio.openingBaseline) {
            setOpeningBaseline(cachedPortfolio.openingBaseline);
          }
          return;
        }
      } catch {
        // Fallback
      }

      try {
        const cachedLookup = await readCompactLookupFromIDB();
        if (!cancelled && cachedLookup && Object.keys(cachedLookup).length > 0) {
          setCompactLookup(cachedLookup);
        }
      } catch {
        // Fallback
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [aersRecords.length]);

  const [toast, setToast] = useState<ToastBanner | null>(null);

  const showToast = useCallback(
    (title: string, detail: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ id: Date.now(), title, detail, tone });
    },
    [],
  );

  const syncFromLiveCloud = useCallback(
    async (silent = true) => {
      if (isUploadingRef.current || Date.now() - lastLocalUploadMutationRef.current < 60_000) {
        return;
      }
      setIsSyncingCloud(true);
      try {
        const cloud = await fetchLiveCloudData();
        const checkedSys = captureSystemActiveDateTime();
        setLastCloudSyncAt(checkedSys.displayLabel);

        if (cloud && Array.isArray(cloud.aersRecords) && cloud.aersRecords.length > 0) {
          if (aersRecords.length > 0 && Date.now() - lastLocalUploadMutationRef.current < 86400_000) {
            if (!silent) {
              showToast('Local Upload Active', 'Your latest local workbook upload is preserved strictly.', 'success');
            }
            return;
          }

          const aersReport = sanitizeAersList(cloud.aersRecords);
          setAersRecords(aersReport);
          if (cloud.aersMeta) setAersMeta(cloud.aersMeta);
          if (cloud.mrpMap) setMrpMap(sanitizeMrpMap(cloud.mrpMap));
          if (cloud.compactLookup) setCompactLookup(cloud.compactLookup);
          if (cloud.openingBaseline) setOpeningBaseline(sanitizeOpeningBaseline(cloud.openingBaseline));
          if (Array.isArray(cloud.monthlySnapshots)) setMonthlySnapshots(sanitizeSnapshotsList(cloud.monthlySnapshots));
          if (Array.isArray(cloud.staffAssignments)) setStaffAssignments(sanitizeStaffAssignments(cloud.staffAssignments));
          if (Array.isArray(cloud.uploadHistory)) setUploadHistory(sanitizeUploadHistoryList(cloud.uploadHistory));

          if (!silent) {
            showToast('Cloud Data Refreshed', `Loaded ${aersReport.length.toLocaleString()} accounts from cloud snapshot.`, 'success');
          }
        } else if (!silent) {
          showToast('No Cloud Snapshot', 'No remote records found.', 'info');
        }
      } catch {
        if (!silent) {
          showToast('Sync Failed', 'Could not fetch remote data.', 'error');
        }
      } finally {
        setIsSyncingCloud(false);
      }
    },
    [aersRecords.length, showToast],
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
      if (isDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {}
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.AERS_MASTER, JSON.stringify(aersRecords));
    } catch {}
  }, [aersRecords]);

  useEffect(() => {
    try {
      if (aersMeta) {
        localStorage.setItem(STORAGE_KEYS.AERS_META, JSON.stringify(aersMeta));
      }
    } catch {}
  }, [aersMeta]);

  useEffect(() => {
    try {
      if (openingBaseline) {
        localStorage.setItem(STORAGE_KEYS.OPENING_BASELINE, JSON.stringify(openingBaseline));
      }
    } catch {}
  }, [openingBaseline]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SNAPSHOTS, JSON.stringify(monthlySnapshots));
    } catch {}
  }, [monthlySnapshots]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.STAFF_ASSIGNMENTS, JSON.stringify(staffAssignments));
    } catch {}
  }, [staffAssignments]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.UPLOAD_HISTORY, JSON.stringify(uploadHistory));
    } catch {}
  }, [uploadHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORICAL_MONTHS, JSON.stringify(uploadedHistoricalMonths));
    } catch {}
  }, [uploadedHistoricalMonths]);

  useEffect(() => {
    try {
      if (fbIncentiveReport) {
        localStorage.setItem(STORAGE_KEYS.FB_INCENTIVE, JSON.stringify(fbIncentiveReport));
      }
    } catch {}
  }, [fbIncentiveReport]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.NOTIF_PREFS, JSON.stringify(notifPrefs));
    } catch {}
  }, [notifPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.WEEKLY_BACKUP, JSON.stringify(weeklyBackupSchedule));
    } catch {}
  }, [weeklyBackupSchedule]);

  useEffect(() => {
    const timer = setInterval(() => {
      try {
        const snoozeVal = localStorage.getItem('wg_v2_backup_snooze_until');
        if (snoozeVal && Number(snoozeVal) > Date.now()) {
          return;
        }
      } catch {}
      const due = evaluateWeeklyBackupSchedule(weeklyBackupSchedule);
      if (due && !weeklyBackupPromptOpen) {
        setWeeklyBackupPromptOpen(true);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [weeklyBackupSchedule, weeklyBackupPromptOpen]);

  const handleAersFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    isUploadingRef.current = true;
    lastLocalUploadMutationRef.current = Date.now();

    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseAersWorkbook(buffer, file.name);

      if (!parsed.records || parsed.records.length === 0) {
        showToast('Upload Error', 'No valid recovery records found in workbook.', 'error');
        isUploadingRef.current = false;
        return;
      }

      setAersRecords(parsed.records);
      setAersMeta(parsed.metadata);
      if (parsed.mrpMap && parsed.mrpMap.size > 0) {
        setMrpMap(parsed.mrpMap);
        try {
          localStorage.setItem(
            STORAGE_KEYS.MRP_MAP,
            JSON.stringify(Object.fromEntries(parsed.mrpMap)),
          );
        } catch {}
      }
      if (parsed.compactAllContracts && Object.keys(parsed.compactAllContracts).length > 0) {
        setCompactLookup(parsed.compactAllContracts);
        writeCompactLookupToIDB(parsed.compactAllContracts).catch(() => {});
      }
      if (parsed.excelOfficerOpeningBaseline) {
        setOpeningBaseline(parsed.excelOfficerOpeningBaseline);
      }

      const totals = getBranchPortfolioTotals(parsed.metadata, parsed.records);
      const checkedSys = captureSystemActiveDateTime();

      const newHistoryEntry: FileUploadHistoryEntry = {
        id: `upl_${Date.now()}`,
        fileName: file.name,
        fileType: 'AERS Workbook',
        fileSizeBytes: file.size,
        uploadedAtIso: new Date().toISOString(),
        systemDate: checkedSys.systemDate,
        systemTime: checkedSys.systemTime,
        systemDateTimeLabel: checkedSys.displayLabel,
        timeZone: checkedSys.timeZone,
        excelPrintedDateTime: parsed.metadata.excelPrintedDateTime,
        recordsCount: parsed.records.length,
        totalPortfolioCount: totals.totalContracts,
        nplCount: totals.closingNplCount,
        closingNplAmount: totals.totalClosingNpl,
        cloudSyncStatus: 'local_only',
        uploadedBy: isAdmin ? 'Admin' : 'Branch User',
      };

      setUploadHistory((prev) => [newHistoryEntry, ...prev]);

      writeActivePortfolioToIDB({
        aersRecords: parsed.records,
        aersMeta: parsed.metadata,
        mrpMap: parsed.mrpMap ? Object.fromEntries(parsed.mrpMap) : {},
        compactLookup: parsed.compactAllContracts || {},
        openingBaseline: parsed.excelOfficerOpeningBaseline || null,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});

      if (isAdmin) {
        publishLiveCloudData({
          aersRecords: parsed.records,
          aersMeta: parsed.metadata,
          mrpMap: parsed.mrpMap ? Object.fromEntries(parsed.mrpMap) : {},
          compactLookup: parsed.compactAllContracts || {},
          openingBaseline: parsed.excelOfficerOpeningBaseline || null,
          updatedAt: new Date().toISOString(),
          updatedBy: 'Admin',
          trackedContracts: [],
          monthlySnapshots,
          staffAssignments,
          uploadHistory: [newHistoryEntry, ...uploadHistory],
          historicalMonths: uploadedHistoricalMonths,
          fbIncentiveReport,
        }).catch(() => {});
      }

      showToast(
        'AERS & MRP Workbook Loaded',
        `Successfully indexed ${parsed.records.length.toLocaleString()} accounts (${file.name}).`,
        'success',
      );
      setAnimKey((k) => k + 1);
    } catch (err) {
      showToast('Parse Failed', err instanceof Error ? err.message : 'Invalid workbook file format.', 'error');
    } finally {
      isUploadingRef.current = false;
      if (e.target) e.target.value = '';
    }
  };

  const branchTotals = useMemo(() => {
    return getBranchPortfolioTotals(aersMeta, aersRecords, selectedOfficer);
  }, [aersMeta, aersRecords, selectedOfficer]);

  return (
    <div className={`min-h-screen ${isDark ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'} font-sans antialiased selection:bg-rose-500 selection:text-white`}>
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md animate-bounce">
          <div className={`p-4 rounded-2xl shadow-2xl border flex items-start gap-3 backdrop-blur-md ${toast.tone === 'success' ? 'bg-emerald-900/90 text-emerald-100 border-emerald-700' : toast.tone === 'error' ? 'bg-rose-900/90 text-rose-100 border-rose-700' : 'bg-slate-900/90 text-slate-100 border-slate-700'}`}>
            <div className="flex-1">
              <h4 className="font-bold text-sm">{toast.title}</h4>
              <p className="text-xs opacity-90 mt-0.5">{toast.detail}</p>
            </div>
            <button onClick={() => setToast(null)} className="text-current opacity-70 hover:opacity-100">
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
          onConfirmReset={async () => {
            setAersRecords([]);
            setAersMeta(null);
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
            try {
              localStorage.setItem('wg_v2_backup_snooze_until', String(Date.now() + 86400_000 * 7));
            } catch {}
            setWeeklyBackupPromptOpen(false);
          }}
          onSnoozeTwoHours={() => {
            try {
              localStorage.setItem('wg_v2_backup_snooze_until', String(Date.now() + 7200_000));
            } catch {}
            setWeeklyBackupPromptOpen(false);
          }}
          onSkipThisWeek={() => {
            try {
              localStorage.setItem('wg_v2_backup_snooze_until', String(Date.now() + 86400_000 * 7));
            } catch {}
            setWeeklyBackupPromptOpen(false);
          }}
        />
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center shadow-lg shadow-rose-500/20 text-white font-black text-lg">
              WG
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-black text-base tracking-tight">WG PULSE</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                  RECOVERY
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Commercial Credit · Leasing & Finance Recovery Control
              </p>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Officer Filter:
            </span>
            <select
              value={selectedOfficer}
              onChange={(e) => setSelectedOfficer(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none cursor-pointer"
            >
              <option value="ALL">All Branch Officers</option>
              <option value="RO">RO Officers Only</option>
              <option value="MO">MO Officers Only</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => syncFromLiveCloud(false)}
              disabled={isSyncingCloud}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              title="Sync Latest Cloud Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin text-rose-500' : ''}`} />
              <span>{isSyncingCloud ? 'Syncing...' : 'Sync Live'}</span>
            </button>

            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/20 cursor-pointer transition">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload AERS</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleAersFileUpload}
                className="hidden"
              />
            </label>

            <button
              onClick={() => setIsDark(!isDark)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
              title="Toggle Theme"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>

            {isAdmin ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                <ShieldCheck className="w-4 h-4" />
                <span>Admin Active</span>
              </div>
            ) : (
              <button
                onClick={() => setAdminModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold transition"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Admin Login</span>
              </button>
            )}

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Navigation Tabs */}
      <nav className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-16 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 flex items-center gap-1 overflow-x-auto py-2.5 no-scrollbar">
          {[
            { id: 'overview', label: 'Dashboard', icon: BarChart3 },
            { id: 'assign_user', label: 'Assign User', icon: Briefcase, count: staffAssignments.length },
            { id: 'below_one', label: 'Below 1 (90R)', icon: Scale },
            { id: 'below_three', label: 'Below 3 Coll.', icon: Banknote },
            { id: 'borderline', label: 'Borderline', icon: Building2 },
            { id: 'worst', label: 'Worst (W)', icon: Flame },
            { id: 'alerts', label: 'Alerts', icon: Bell },
            { id: 'rewards', label: 'XP Rewards', icon: Trophy },
            { id: 'fb_incentive', label: 'FB Incentive', icon: BadgeDollarSign },
            { id: 'product_history', label: 'Analytics', icon: PieChart },
            { id: 'settings', label: 'Settings & Lookup', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeNav === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveNav(tab.id as NavSection)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition shrink-0 ${active ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-rose-500 text-white'}`}>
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
        {activeNav === 'overview' && (
          <div className="space-y-6">
            <KpiStrip
              aersRecords={aersRecords}
              aersMeta={aersMeta}
              mrpMap={mrpMap}
              selectedOfficer={selectedOfficer}
              animKey={animKey}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-black text-base">Daily Age Evaluation & Borderline Risk Engine</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Age buckets, next-month borderline exposure, and BM-reconciled Opening vs. Closing NPL per officer update automatically from your daily AERS report.
                    </p>
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Opening NPL</span>
                    <p className="font-bold text-sm">
                      {branchTotals.openingNplCount} accts · Rs. {branchTotals.totalOpNpl.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Closing NPL</span>
                    <p className="font-bold text-sm text-rose-600 dark:text-rose-400">
                      {branchTotals.closingNplCount} accts · Rs. {branchTotals.totalClosingNpl.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Report Timestamp</span>
                    <p className="font-bold text-xs">
                      {aersMeta?.excelPrintedDateTime || aersMeta?.systemDate || 'Live Index Active'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h3 className="font-black text-base mb-1">Recovery Strategy Hub</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    Targeted collection support, staff follow-up monitoring, and XP reward leaderboards.
                  </p>
                  <div className="rounded-xl overflow-hidden mb-4 border border-slate-200 dark:border-slate-700">
                    <img src={strategyHeroImg} alt="Strategy" className="w-full h-32 object-cover" onError={(e)=>{e.currentTarget.style.display='none'}} />
                  </div>
                </div>
                <button
                  onClick={() => setActiveNav('assign_user')}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition"
                >
                  Open Assign User Follow-Up
                </button>
              </div>
            </div>
          </div>
        )}

        {activeNav === 'assign_user' && (
          <StaffFollowUpMonitorPanel
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            compactLookup={compactLookup}
            mrpMap={mrpMap}
            assignments={staffAssignments}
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
            isDark={isDark}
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
          />
        )}

        {activeNav === 'borderline' && (
          <NextMonthBorderlineCardsPanel
            aersRecords={aersRecords}
            mrpMap={mrpMap}
          />
        )}

        {activeNav === 'worst' && (
          <WorstCasePanel
            aersRecords={aersRecords}
            mrpMap={mrpMap}
          />
        )}

        {activeNav === 'alerts' && (
          <AlertsNotificationsPanel
            aersRecords={aersRecords}
            mrpMap={mrpMap}
            prefs={notifPrefs}
            permissionState="granted"
            onUpdatePrefs={(p) => setNotifPrefs(p)}
            onRequestPermission={() => {}}
            onTestPopup={() => {}}
          />
        )}

        {activeNav === 'rewards' && (
          <XpRewardsHubPanel
            staffAssignments={staffAssignments}
            aersRecords={aersRecords}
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
            onUpdateCustomMapping={() => {}}
            onClearFbReport={() => setFbIncentiveReport(null)}
          />
        )}

        {activeNav === 'product_history' && (
          <AnalyticsCharts
            aersRecords={aersRecords}
            aersMeta={aersMeta}
            snapshots={monthlySnapshots}
            isDark={isDark}
            onAddSnapshot={() => {}}
            onUpdateSnapshot={() => {}}
            onDeleteSnapshot={() => {}}
          />
        )}

        {activeNav === 'settings' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              {[
                { id: 'lookup', label: 'Master Lookup & Admin' },
                { id: 'history', label: 'Upload History' },
                { id: 'backup', label: 'Backup & Restore' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  onClick={() => setSettingsSubTab(sub.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${settingsSubTab === sub.id ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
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
                onUploadAersFile={() => {}}
              />
            )}

            {settingsSubTab === 'history' && (
              <UploadHistoryPanel
                uploadHistory={uploadHistory}
                aersMeta={aersMeta}
                isAdmin={isAdmin}
                isSyncingCloud={isSyncingCloud}
                lastCloudSyncAt={lastCloudSyncAt}
                onSyncLiveNow={() => syncFromLiveCloud(false)}
                onForcePublishNow={async () => {}}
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
                onExportBackup={() => {}}
                onRestoreBackup={(backupData: any) => {
                  if (backupData?.aersRecords) setAersRecords(backupData.aersRecords);
                  if (backupData?.aersMeta) setAersMeta(backupData.aersMeta);
                  if (backupData?.staffAssignments) setStaffAssignments(backupData.staffAssignments);
                  showToast('Backup Restored', 'Application state restored successfully.', 'success');
                }}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}