import * as XLSX from 'xlsx';
import type {
  AersMetadata,
  AersRecord,
  CompactContractSnapshot,
  HistoricalMonthDataset,
  HistoricalOfficerMonthMetrics,
  MonthlySnapshot,
  SnapshotOfficerMonthlyEntry,
} from '../types/recovery';
import {
  HISTORICAL_BASELINE_MONTHS,
  getOfficerProfile,
  isOfficerActiveInMonth,
} from '../data/historicalBranchPerformance';
import {
  getActiveReportMonthKey,
  getNormalizedOfficerRole,
  getOfficerByOfficeType,
} from './recoveryEngine';

export interface BranchMonthTotals {
  monthKey: string;
  label: string;
  source: HistoricalMonthDataset['source'];
  isLiveMonth: boolean;
  activeOfficerCount: number;
  resignedInMonthCount: number;
  totalContracts: number;
  belowOneCount: number;
  ratio90Pct: number;
  openingDebtor: number;
  closingDebtor: number;
  debtorVariance: number;
  openingNpl: number;
  closingNpl: number;
  nplVariance: number;
  below3DueBudget: number;
  below3Collection: number;
  below3RatioPct: number;
  below3Variance: number;
  disbursementCases: number;
  disbursementFinanceAmount: number;
  disbursementMb: number;
  disbursementFb: number;
  disbursementTw: number;
  disbursementOther: number;
  above2Count: number;
  fullPaidTotalContracts: number;
  fullPaidCount: number;
  fullPaidRatioPct: number;
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  appril: '04',
  aprill: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

export function formatMonthKeyLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return monthKey;
  }
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseExcelNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : undefined;
  }
  const str = String(raw ?? '').trim();
  if (!str || str === '-' || str === '#N/A' || str === '#DIV/0!' || str === '#VALUE!') {
    return undefined;
  }
  const numericStr = str.replace(/[^0-9.-]/g, '');
  if (!numericStr || numericStr === '-' || numericStr === '.') return undefined;
  const val = Number(numericStr);
  return Number.isFinite(val) ? val : undefined;
}

/**
 * Computes compact per-officer monthly summary (stored inside MonthlySnapshot)
 * so completed months from Nov 2026 onward stay preserved automatically even after
 * uploading next month's daily/monthly AERS workbook.
 */
export function buildOfficerMonthlyPerfMap(
  aersRecords: AersRecord[],
  aersMeta: AersMetadata | null | undefined,
  compactLookup?: Record<string, CompactContractSnapshot>,
): Record<string, SnapshotOfficerMonthlyEntry> {
  const map = new Map<string, SnapshotOfficerMonthlyEntry>();

  const ensure = (officer: string, role: 'RO' | 'MO'): SnapshotOfficerMonthlyEntry => {
    const clean = (officer || '').trim() || 'Unknown';
    const key = `${role}::${clean.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) return existing;
    const entry: SnapshotOfficerMonthlyEntry = {
      officer: clean,
      role,
      totalCount: 0,
      belowOneCount: 0,
      dueBudget: 0,
      totalCollection: 0,
      opDebtor: 0,
      closingDebtor: 0,
      opNpl: 0,
      closingNpl: 0,
      above2Count: 0,
      fullPaidCount: 0,
    };
    map.set(key, entry);
    return entry;
  };

  const bm = aersMeta?.bmBranchSnapshot;

  // 1. Seed from authoritative BM Dashboard RO/MO aggregates first
  if (bm) {
    for (const r of [...(bm.roPerformance ?? []), ...(bm.moPerformance ?? [])]) {
      const role: 'RO' | 'MO' = r.role === 'MO' ? 'MO' : 'RO';
      const entry = ensure(r.officer, role);
      entry.totalCount = r.totalCount || 0;
      entry.belowOneCount = r.belowOneCount || 0;
      entry.dueBudget = r.dueBudget || 0;
      entry.totalCollection = r.totalCollection || 0;
      entry.closingDebtor = r.closingDebtor || 0;
      entry.opNpl = r.opNpl || 0;
      entry.closingNpl = r.closingNpl || 0;
    }

    if (bm.belowThreeSummary?.byOfficer?.length) {
      for (const b3 of bm.belowThreeSummary.byOfficer) {
        const role: 'RO' | 'MO' = getNormalizedOfficerRole(b3.role) === 'MO' ? 'MO' : 'RO';
        const entry = ensure(b3.officer, role);
        if (b3.dueAmount > 0) entry.dueBudget = b3.dueAmount;
        if (b3.collectedAmount > 0) entry.totalCollection = b3.collectedAmount;
      }
    }
  }

  // 2. Compute exact Opening/Closing Debtor, Above-2 Count, and Full-Paid Count from compactLookup (or aersRecords)
  const compactEntries = compactLookup ? Object.values(compactLookup) : [];
  if (compactEntries.length > 0) {
    const agg = new Map<
      string,
      {
        officer: string;
        role: 'RO' | 'MO';
        totalCount: number;
        belowOneCount: number;
        opDebtor: number;
        closingDebtor: number;
        opNpl: number;
        closingNpl: number;
        dueBudget: number;
        totalCollection: number;
        above2Count: number;
        fullPaidCount: number;
      }
    >();

    for (const snap of compactEntries) {
      const role = getNormalizedOfficerRole(snap.ot);
      if (role === 'OTHER') continue;
      const officer = getOfficerByOfficeType({
        officeType: snap.ot,
        marketingOfficer: snap.mo,
        recoveryOfficer: snap.ro,
        ro: snap.or,
      });
      if (!officer || /^unassigned/i.test(officer)) continue;
      const key = `${role}::${officer.toLowerCase()}`;
      const curr = agg.get(key) ?? {
        officer,
        role,
        totalCount: 0,
        belowOneCount: 0,
        opDebtor: 0,
        closingDebtor: 0,
        opNpl: 0,
        closingNpl: 0,
        dueBudget: 0,
        totalCollection: 0,
        above2Count: 0,
        fullPaidCount: 0,
      };
      curr.totalCount += 1;
      const ca = Number(snap.ca) || 0;
      if (ca <= 1.0) curr.belowOneCount += 1;
      if (ca >= 2.0) curr.above2Count += 1;
      curr.opDebtor += Number(snap.od) || 0;
      curr.closingDebtor += Number(snap.cd) || 0;
      curr.opNpl += Number(snap.on) || 0;
      curr.closingNpl += Number(snap.np) || 0;
      const du = Number(snap.du) || 0;
      const co = Number(snap.co) || 0;
      if (ca < 3.0) {
        curr.dueBudget += du;
        curr.totalCollection += co;
      }
      if ((du > 0 && co >= du) || (du === 0 && co > 0 && (Number(snap.cd) || 0) <= 0)) {
        curr.fullPaidCount += 1;
      }
      agg.set(key, curr);
    }

    for (const [key, item] of agg.entries()) {
      const entry = ensure(item.officer, item.role);
      if (entry.totalCount === 0) entry.totalCount = item.totalCount;
      if (entry.belowOneCount === 0) entry.belowOneCount = item.belowOneCount;
      entry.opDebtor = round2(item.opDebtor);
      if (entry.closingDebtor === 0) entry.closingDebtor = round2(item.closingDebtor);
      if (entry.opNpl === 0) entry.opNpl = round2(item.opNpl);
      if (entry.closingNpl === 0) entry.closingNpl = round2(item.closingNpl);
      if (entry.dueBudget === 0) entry.dueBudget = round2(item.dueBudget);
      if (entry.totalCollection === 0) entry.totalCollection = round2(item.totalCollection);
      entry.above2Count = item.above2Count;
      entry.fullPaidCount = item.fullPaidCount;
      map.set(key, entry);
    }
  } else if (aersRecords.length > 0) {
    // Fallback when compactLookup wasn't persisted in older live-pulse-data.json
    const agg = new Map<
      string,
      {
        officer: string;
        role: 'RO' | 'MO';
        opDebtor: number;
        closingDebtor: number;
        opNpl: number;
        closingNpl: number;
        above2Count: number;
        fullPaidCount: number;
        totalCount: number;
        belowOneCount: number;
        dueBudget: number;
        totalCollection: number;
      }
    >();

    for (const r of aersRecords) {
      const role = getNormalizedOfficerRole(r.officeType);
      if (role === 'OTHER') continue;
      const officer = getOfficerByOfficeType(r);
      if (!officer || /^unassigned/i.test(officer)) continue;
      const key = `${role}::${officer.toLowerCase()}`;
      const curr = agg.get(key) ?? {
        officer,
        role,
        opDebtor: 0,
        closingDebtor: 0,
        opNpl: 0,
        closingNpl: 0,
        above2Count: 0,
        fullPaidCount: 0,
        totalCount: 0,
        belowOneCount: 0,
        dueBudget: 0,
        totalCollection: 0,
      };
      curr.totalCount += 1;
      const ca = Number(r.currentAge) || 0;
      if (ca <= 1.0) curr.belowOneCount += 1;
      if (ca >= 2.0) curr.above2Count += 1;
      curr.opDebtor += Number(r.opBalDebtor) || 0;
      curr.closingDebtor += Number(r.closingDebtor) || 0;
      curr.opNpl += Number(r.opNpl) || 0;
      curr.closingNpl += Number(r.npl) || 0;
      const du = Number(r.currentMonthDue || r.dueBudgetMonth) || 0;
      const co = Number(r.totalCollection) || 0;
      if (ca < 3.0) {
        curr.dueBudget += du;
        curr.totalCollection += co;
      }
      if ((du > 0 && co >= du) || (du === 0 && co > 0 && (Number(r.closingDebtor) || 0) <= 0)) {
        curr.fullPaidCount += 1;
      }
      agg.set(key, curr);
    }

    for (const [key, item] of agg.entries()) {
      const entry = ensure(item.officer, item.role);
      if (entry.totalCount === 0) entry.totalCount = item.totalCount;
      if (entry.belowOneCount === 0) entry.belowOneCount = item.belowOneCount;
      if (entry.opDebtor === 0) entry.opDebtor = round2(item.opDebtor);
      if (entry.closingDebtor === 0) entry.closingDebtor = round2(item.closingDebtor);
      if (entry.opNpl === 0) entry.opNpl = round2(item.opNpl);
      if (entry.closingNpl === 0) entry.closingNpl = round2(item.closingNpl);
      if (entry.dueBudget === 0) entry.dueBudget = round2(item.dueBudget);
      if (entry.totalCollection === 0) entry.totalCollection = round2(item.totalCollection);
      if (entry.above2Count === 0) entry.above2Count = item.above2Count;
      if (entry.fullPaidCount === 0) entry.fullPaidCount = item.fullPaidCount;
      map.set(key, entry);
    }
  }

  const out: Record<string, SnapshotOfficerMonthlyEntry> = {};
  for (const [k, v] of map.entries()) {
    out[k] = v;
  }
  return out;
}

function snapshotEntryToHistoricalMetrics(
  entry: SnapshotOfficerMonthlyEntry,
  monthKey: string,
): HistoricalOfficerMonthMetrics {
  const profile = getOfficerProfile(entry.officer);
  const ratio90Pct =
    entry.totalCount > 0 ? round1((entry.belowOneCount / entry.totalCount) * 100) : undefined;
  const below3RatioPct =
    entry.dueBudget > 0 ? round1((entry.totalCollection / entry.dueBudget) * 100) : undefined;
  const below3Variance =
    entry.dueBudget > 0 || entry.totalCollection > 0
      ? round2(entry.totalCollection - entry.dueBudget)
      : undefined;
  const debtorVariance =
    entry.opDebtor > 0
      ? round2(entry.opDebtor - entry.closingDebtor)
      : undefined;
  const nplVariance = round2(entry.opNpl - entry.closingNpl);
  const fullPaidRatioPct =
    entry.totalCount > 0 && entry.fullPaidCount > 0
      ? round1((entry.fullPaidCount / entry.totalCount) * 100)
      : undefined;

  return {
    officer: profile.officer !== 'Unknown' ? profile.officer : entry.officer,
    department: profile.department,
    role: entry.role,
    employmentStatus: profile.employmentStatus,
    activeInMonth:
      entry.totalCount > 0 ||
      entry.closingDebtor > 0 ||
      entry.closingNpl > 0 ||
      isOfficerActiveInMonth(profile, monthKey),
    totalContracts: entry.totalCount > 0 ? entry.totalCount : undefined,
    belowOneCount: entry.totalCount > 0 ? entry.belowOneCount : undefined,
    ratio90Pct,
    openingDebtor: entry.opDebtor > 0 ? entry.opDebtor : undefined,
    closingDebtor: entry.closingDebtor > 0 ? entry.closingDebtor : undefined,
    debtorVariance,
    openingNpl: entry.opNpl,
    closingNpl: entry.closingNpl,
    nplVariance,
    below3DueBudget: entry.dueBudget > 0 ? entry.dueBudget : undefined,
    below3Collection: entry.totalCollection > 0 ? entry.totalCollection : undefined,
    below3RatioPct,
    below3Variance,
    above2Count: entry.above2Count > 0 || entry.totalCount > 0 ? entry.above2Count : undefined,
    fullPaidTotalContracts:
      entry.fullPaidCount > 0 && entry.totalCount > 0 ? entry.totalCount : undefined,
    fullPaidCount: entry.fullPaidCount > 0 ? entry.fullPaidCount : undefined,
    fullPaidRatioPct,
  };
}

/**
 * Automatically builds the live month dataset (e.g. Nov 2026 LIVE and any future months)
 * directly from the active uploaded AERS / MRP workbook without manual input.
 */
export function buildLiveMonthDataset(
  aersRecords: AersRecord[],
  aersMeta: AersMetadata | null | undefined,
  compactLookup?: Record<string, CompactContractSnapshot>,
): HistoricalMonthDataset | null {
  const hasLiveContent =
    aersRecords.length > 0 ||
    Boolean(aersMeta?.bmBranchSnapshot?.roPerformance?.length) ||
    Boolean(aersMeta?.bmBranchSnapshot?.moPerformance?.length) ||
    Boolean(compactLookup && Object.keys(compactLookup).length > 0);

  if (!hasLiveContent) return null;

  const monthKey = getActiveReportMonthKey(aersMeta);
  const perfMap = buildOfficerMonthlyPerfMap(aersRecords, aersMeta, compactLookup);
  const officers = Object.values(perfMap)
    .map((e) => snapshotEntryToHistoricalMetrics(e, monthKey))
    .filter((o) => o.activeInMonth)
    .sort((a, b) => a.officer.localeCompare(b.officer));

  if (officers.length === 0) return null;

  return {
    monthKey,
    label: `${formatMonthKeyLabel(monthKey)} (LIVE)`,
    source: 'live_aers',
    isLiveMonth: true,
    updatedAt: aersMeta?.printedDateTime || aersMeta?.uploadedAt,
    officers,
  };
}

/**
 * Automatically builds completed month records for 2026-11+ from saved daily/monthly snapshots
 * whenever the active uploaded file moves into a newer month (e.g. 2026-12, 2027-01).
 */
export function buildArchivedSnapshotMonths(
  monthlySnapshots: MonthlySnapshot[],
  excludeMonthKeys: Set<string>,
): HistoricalMonthDataset[] {
  const latestPerMonth = new Map<string, MonthlySnapshot>();
  for (const snap of monthlySnapshots) {
    const mKey = snap.monthKey || snap.snapshotDate?.slice(0, 7);
    if (!mKey || mKey <= '2026-10' || excludeMonthKeys.has(mKey)) continue;
    if (!snap.officerMonthlyPerf || Object.keys(snap.officerMonthlyPerf).length === 0) {
      continue;
    }
    const prev = latestPerMonth.get(mKey);
    if (!prev || snap.snapshotDate >= prev.snapshotDate) {
      latestPerMonth.set(mKey, snap);
    }
  }

  return Array.from(latestPerMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, snap]) => ({
      monthKey,
      label: formatMonthKeyLabel(monthKey),
      source: 'snapshot_archive' as const,
      isLiveMonth: false,
      updatedAt: snap.uploadedAt || snap.snapshotDate,
      officers: Object.values(snap.officerMonthlyPerf || {})
        .map((e) => snapshotEntryToHistoricalMetrics(e, monthKey))
        .filter((o) => o.activeInMonth)
        .sort((a, b) => a.officer.localeCompare(b.officer)),
    }));
}

/**
 * Merges PDF Baseline (Apr-Oct 2026) + Admin Excel Historical Imports + Auto-Archived Snapshots + Current LIVE Month.
 */
export function mergeCompletePerformanceTimeline(params: {
  uploadedHistoricalMonths?: HistoricalMonthDataset[];
  monthlySnapshots: MonthlySnapshot[];
  aersRecords: AersRecord[];
  aersMeta: AersMetadata | null | undefined;
  compactLookup?: Record<string, CompactContractSnapshot>;
}): HistoricalMonthDataset[] {
  const byMonth = new Map<string, HistoricalMonthDataset>();

  for (const m of HISTORICAL_BASELINE_MONTHS) {
    byMonth.set(m.monthKey, m);
  }

  if (params.uploadedHistoricalMonths?.length) {
    for (const m of params.uploadedHistoricalMonths) {
      if (!m?.monthKey || !Array.isArray(m.officers) || m.officers.length === 0) continue;
      const existing = byMonth.get(m.monthKey);
      if (!existing) {
        byMonth.set(m.monthKey, m);
      } else {
        // Merge uploaded metrics over baseline officer-by-officer so no column is lost
        const offMap = new Map<string, HistoricalOfficerMonthMetrics>(
          existing.officers.map((o) => [o.officer.toLowerCase(), o]),
        );
        for (const inc of m.officers) {
          const prev = offMap.get(inc.officer.toLowerCase());
          offMap.set(inc.officer.toLowerCase(), prev ? { ...prev, ...inc } : inc);
        }
        byMonth.set(m.monthKey, {
          ...existing,
          ...m,
          officers: Array.from(offMap.values()).sort((a, b) =>
            a.officer.localeCompare(b.officer),
          ),
        });
      }
    }
  }

  const liveMonth = buildLiveMonthDataset(
    params.aersRecords,
    params.aersMeta,
    params.compactLookup,
  );

  const excludeKeys = new Set<string>();
  if (liveMonth) excludeKeys.add(liveMonth.monthKey);

  const archived = buildArchivedSnapshotMonths(params.monthlySnapshots, excludeKeys);
  for (const m of archived) {
    byMonth.set(m.monthKey, m);
  }

  if (liveMonth) {
    byMonth.set(liveMonth.monthKey, liveMonth);
  }

  return Array.from(byMonth.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey),
  );
}

export function computeBranchMonthTotals(
  month: HistoricalMonthDataset,
  departmentFilter: 'ALL' | 'Recoveries' | 'Credit' | 'Micro Finance' = 'ALL',
  includeResignedInHistory = true,
): BranchMonthTotals {
  const rows = month.officers.filter((o) => {
    if (!o.activeInMonth) return false;
    if (!includeResignedInHistory && o.employmentStatus === 'resigned') return false;
    if (departmentFilter !== 'ALL' && o.department !== departmentFilter) return false;
    return true;
  });

  const totalContracts = rows.reduce((s, r) => s + (r.totalContracts || 0), 0);
  const belowOneCount = rows.reduce((s, r) => s + (r.belowOneCount || 0), 0);
  const ratio90Pct =
    totalContracts > 0 ? round1((belowOneCount / totalContracts) * 100) : 0;

  const openingDebtor = round2(rows.reduce((s, r) => s + (r.openingDebtor || 0), 0));
  const closingDebtor = round2(rows.reduce((s, r) => s + (r.closingDebtor || 0), 0));
  const debtorVariance = round2(rows.reduce((s, r) => s + (r.debtorVariance || 0), 0));

  const openingNpl = round2(rows.reduce((s, r) => s + (r.openingNpl || 0), 0));
  const closingNpl = round2(rows.reduce((s, r) => s + (r.closingNpl || 0), 0));
  const nplVariance = round2(openingNpl - closingNpl);

  const below3DueBudget = round2(rows.reduce((s, r) => s + (r.below3DueBudget || 0), 0));
  const below3Collection = round2(rows.reduce((s, r) => s + (r.below3Collection || 0), 0));
  const below3RatioPct =
    below3DueBudget > 0 ? round1((below3Collection / below3DueBudget) * 100) : 0;
  const below3Variance = round2(below3Collection - below3DueBudget);

  const disbursementCases = rows.reduce((s, r) => s + (r.disbursementCases || 0), 0);
  const disbursementFinanceAmount = round2(
    rows.reduce((s, r) => s + (r.disbursementFinanceAmount || 0), 0),
  );
  const disbursementMb = rows.reduce((s, r) => s + (r.disbursementMb || 0), 0);
  const disbursementFb = rows.reduce((s, r) => s + (r.disbursementFb || 0), 0);
  const disbursementTw = rows.reduce((s, r) => s + (r.disbursementTw || 0), 0);
  const disbursementOther = rows.reduce((s, r) => s + (r.disbursementOther || 0), 0);

  const above2Count = rows.reduce((s, r) => s + (r.above2Count || 0), 0);
  const fullPaidTotalContracts = rows.reduce(
    (s, r) => s + (r.fullPaidTotalContracts || 0),
    0,
  );
  const fullPaidCount = rows.reduce((s, r) => s + (r.fullPaidCount || 0), 0);
  const fullPaidRatioPct =
    fullPaidTotalContracts > 0
      ? round1((fullPaidCount / fullPaidTotalContracts) * 100)
      : 0;

  return {
    monthKey: month.monthKey,
    label: month.label,
    source: month.source,
    isLiveMonth: Boolean(month.isLiveMonth),
    activeOfficerCount: rows.length,
    resignedInMonthCount: rows.filter((r) => r.employmentStatus === 'resigned').length,
    totalContracts,
    belowOneCount,
    ratio90Pct,
    openingDebtor,
    closingDebtor,
    debtorVariance,
    openingNpl,
    closingNpl,
    nplVariance,
    below3DueBudget,
    below3Collection,
    below3RatioPct,
    below3Variance,
    disbursementCases,
    disbursementFinanceAmount,
    disbursementMb,
    disbursementFb,
    disbursementTw,
    disbursementOther,
    above2Count,
    fullPaidTotalContracts,
    fullPaidCount,
    fullPaidRatioPct,
  };
}

/**
 * Optional Admin Excel Importer for past/supplemental historical sheets.
 * Supports tidy flat tables OR multi-block sheets (90 Ratio, DEBTOR, NPL, BELOW 3, DISBURSEMENT, ABOVE 2, FULL PAID).
 */
export function parseHistoricalPerformanceWorkbook(
  buffer: ArrayBuffer,
  _fileName?: string,
): { months: HistoricalMonthDataset[]; importedCount: number } {
  const wb = XLSX.read(buffer, { type: 'array' });
  const monthMap = new Map<string, Map<string, HistoricalOfficerMonthMetrics>>();

  const ensureOfficer = (
    monthKey: string,
    officerRaw: string,
  ): HistoricalOfficerMonthMetrics => {
    const clean = officerRaw.trim().toLowerCase();
    const profile = getOfficerProfile(clean);
    let mMap = monthMap.get(monthKey);
    if (!mMap) {
      mMap = new Map();
      monthMap.set(monthKey, mMap);
    }
    const existing = mMap.get(clean);
    if (existing) return existing;
    const item: HistoricalOfficerMonthMetrics = {
      officer: profile.officer !== 'Unknown' ? profile.officer : clean,
      department: profile.department,
      role: profile.defaultRole,
      employmentStatus: profile.employmentStatus,
      activeInMonth: true,
    };
    mMap.set(clean, item);
    return item;
  };

  const resolveMonthKeyFromCell = (cellText: string): string | null => {
    const clean = cellText.trim().toLowerCase();
    const isoMatch = clean.match(/\b(202[5-9])[-/](0?[1-9]|1[0-2])\b/);
    if (isoMatch) {
      return `${isoMatch[1]}-${String(Number(isoMatch[2])).padStart(2, '0')}`;
    }
    for (const [name, mm] of Object.entries(MONTH_NAME_MAP)) {
      if (new RegExp(`\\b${name}\\b`, 'i').test(clean)) {
        const yrMatch = clean.match(/\b(202[5-9])\b/);
        const yr = yrMatch ? yrMatch[1] : '2026';
        return `${yr}-${mm}`;
      }
    }
    return null;
  };

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    if (!rows || rows.length < 2) continue;

    // 1. Check if sheet is a tidy flat format (e.g., Month | Officer | Department | Total Contracts | Below 1 | ...)
    let headerRowIdx = -1;
    let officerCol = -1;
    let monthCol = -1;

    for (let r = 0; r < Math.min(12, rows.length); r++) {
      const cells = (rows[r] || []).map((c) => String(c ?? '').trim().toLowerCase());
      const offIdx = cells.findIndex((c) => /^officer(\s*name)?$/i.test(c));
      if (offIdx >= 0) {
        headerRowIdx = r;
        officerCol = offIdx;
        monthCol = cells.findIndex((c) => /^month(\s*key)?$/i.test(c));
        break;
      }
    }

    if (headerRowIdx < 0 || officerCol < 0) continue;

    const headerCells = (rows[headerRowIdx] || []).map((c) =>
      String(c ?? '').trim().toLowerCase(),
    );

    if (monthCol >= 0) {
      // Tidy long format (1 row per officer per month)
      const colIdx = (pattern: RegExp) =>
        headerCells.findIndex((h) => pattern.test(h));
      const cTot = colIdx(/total\s*contract/);
      const cB1 = colIdx(/below\s*1/);
      const cOpDeb = colIdx(/op(ening)?\s*deb/);
      const cClDeb = colIdx(/cl(osing)?\s*deb/);
      const cOpNpl = colIdx(/op(ening)?\s*npl/);
      const cClNpl = colIdx(/cl(osing)?\s*npl/);
      const cB3Due = colIdx(/below\s*3.*(due|budget)/);
      const cB3Coll = colIdx(/below\s*3.*(coll|rental)/);
      const cCases = colIdx(/total\s*case|disb.*case/);
      const cFinAmt = colIdx(/finance\s*amt|finance\s*amount/);
      const cMb = colIdx(/^mb$/);
      const cFb = colIdx(/^fb$/);
      const cTw = colIdx(/^tw$/);
      const cOth = colIdx(/^other$/);
      const cAb2 = colIdx(/above\s*2|closing\s*2/);
      const cFpTot = colIdx(/full\s*paid.*total|total.*mo/);
      const cFpCnt = colIdx(/full\s*paid.*count/);

      for (let r = headerRowIdx + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const officer = String(row[officerCol] ?? '').trim();
        const mRaw = String(row[monthCol] ?? '').trim();
        const mKey = resolveMonthKeyFromCell(mRaw);
        if (!officer || !mKey || /^(total|grand\s*total)/i.test(officer)) continue;
        const target = ensureOfficer(mKey, officer);
        const setNum = (idx: number, assign: (v: number) => void) => {
          if (idx < 0) return;
          const v = parseExcelNumber(row[idx]);
          if (v !== undefined) assign(v);
        };
        setNum(cTot, (v) => (target.totalContracts = Math.round(v)));
        setNum(cB1, (v) => (target.belowOneCount = Math.round(v)));
        setNum(cOpDeb, (v) => (target.openingDebtor = v));
        setNum(cClDeb, (v) => (target.closingDebtor = v));
        setNum(cOpNpl, (v) => (target.openingNpl = v));
        setNum(cClNpl, (v) => (target.closingNpl = v));
        setNum(cB3Due, (v) => (target.below3DueBudget = v));
        setNum(cB3Coll, (v) => (target.below3Collection = v));
        setNum(cCases, (v) => (target.disbursementCases = Math.round(v)));
        setNum(cFinAmt, (v) => (target.disbursementFinanceAmount = v));
        setNum(cMb, (v) => (target.disbursementMb = Math.round(v)));
        setNum(cFb, (v) => (target.disbursementFb = Math.round(v)));
        setNum(cTw, (v) => (target.disbursementTw = Math.round(v)));
        setNum(cOth, (v) => (target.disbursementOther = Math.round(v)));
        setNum(cAb2, (v) => (target.above2Count = Math.round(v)));
        setNum(cFpTot, (v) => (target.fullPaidTotalContracts = Math.round(v)));
        setNum(cFpCnt, (v) => (target.fullPaidCount = Math.round(v)));
      }
      continue;
    }

    // 2. Multi-month horizontal blocks (matching WG PDF / Excel workbook layout!)
    const bannerRow = rows[Math.max(0, headerRowIdx - 1)] || [];
    const topRow = rows[Math.max(0, headerRowIdx - 2)] || [];
    const colMonth = new Array<string | null>(headerCells.length).fill(null);
    let currentMKey: string | null = null;
    for (let c = 0; c < headerCells.length; c++) {
      const m1 = resolveMonthKeyFromCell(String(bannerRow[c] ?? ''));
      const m2 = resolveMonthKeyFromCell(String(topRow[c] ?? ''));
      if (m1 || m2) currentMKey = m1 || m2;
      colMonth[c] = currentMKey;
    }

    const sNameLow = sheetName.toLowerCase();
    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const officer = String(row[officerCol] ?? '').trim();
      if (!officer || /^(total|grand\s*total|branch|#n\/a)/i.test(officer)) continue;

      for (let c = officerCol + 1; c < headerCells.length; c++) {
        const mKey = colMonth[c];
        if (!mKey) continue;
        const h = headerCells[c];
        const v = parseExcelNumber(row[c]);
        if (v === undefined) continue;
        const target = ensureOfficer(mKey, officer);

        if (/90\s*ratio|below\s*1/.test(sNameLow) || /below\s*1/.test(h)) {
          if (/total\s*contract/.test(h)) target.totalContracts = Math.round(v);
          else if (/below\s*1/.test(h)) target.belowOneCount = Math.round(v);
        } else if (/debtor/.test(sNameLow) || /debtor/.test(h)) {
          if (/op/.test(h)) target.openingDebtor = v;
          else if (/col|clos/.test(h)) target.closingDebtor = v;
        } else if (/npl/.test(sNameLow) || /\bnpl\b/.test(h)) {
          if (/op/.test(h)) target.openingNpl = v;
          else if (/cl/.test(h)) target.closingNpl = v;
        } else if (/below\s*3/.test(sNameLow) || /below\s*3/.test(h)) {
          if (/budget|due/.test(h)) target.below3DueBudget = v;
          else if (/coll|rental/.test(h)) target.below3Collection = v;
        } else if (/disb|case|marketing/.test(sNameLow) || /finance\s*amount/.test(h)) {
          if (/total\s*case/.test(h)) target.disbursementCases = Math.round(v);
          else if (/finance/.test(h)) target.disbursementFinanceAmount = v;
          else if (/^mb$/.test(h)) target.disbursementMb = Math.round(v);
          else if (/^fb$/.test(h)) target.disbursementFb = Math.round(v);
          else if (/^tw$/.test(h)) target.disbursementTw = Math.round(v);
          else if (/^other$/.test(h)) target.disbursementOther = Math.round(v);
        } else if (/above\s*2/.test(sNameLow) || /closing\s*2/.test(h)) {
          if (/closing\s*2/.test(h)) target.above2Count = Math.round(v);
        } else if (/full\s*paid/.test(sNameLow) || /full\s*paid/.test(h)) {
          if (/total\s*contract/.test(h)) target.fullPaidTotalContracts = Math.round(v);
          else if (/count/.test(h)) target.fullPaidCount = Math.round(v);
        }
      }
    }
  }

  const months: HistoricalMonthDataset[] = [];
  for (const [monthKey, offMap] of monthMap.entries()) {
    const officers = Array.from(offMap.values()).map((o) => {
      if (o.totalContracts && o.totalContracts > 0 && o.belowOneCount !== undefined) {
        o.ratio90Pct = round1((o.belowOneCount / o.totalContracts) * 100);
      }
      if (o.openingDebtor !== undefined && o.closingDebtor !== undefined) {
        o.debtorVariance = round2(o.openingDebtor - o.closingDebtor);
      }
      if (o.openingNpl !== undefined && o.closingNpl !== undefined) {
        o.nplVariance = round2(o.openingNpl - o.closingNpl);
      }
      if (o.below3DueBudget && o.below3DueBudget > 0 && o.below3Collection !== undefined) {
        o.below3RatioPct = round1((o.below3Collection / o.below3DueBudget) * 100);
        o.below3Variance = round2(o.below3Collection - o.below3DueBudget);
      }
      if (o.fullPaidTotalContracts && o.fullPaidTotalContracts > 0 && o.fullPaidCount !== undefined) {
        o.fullPaidRatioPct = round1((o.fullPaidCount / o.fullPaidTotalContracts) * 100);
      }
      return o;
    });
    if (officers.length > 0) {
      months.push({
        monthKey,
        label: formatMonthKeyLabel(monthKey),
        source: 'excel_import',
        officers: officers.sort((a, b) => a.officer.localeCompare(b.officer)),
      });
    }
  }

  months.sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  return {
    months,
    importedCount: months.reduce((s, m) => s + m.officers.length, 0),
  };
}

export function exportHistoricalPerformanceWorkbook(
  months: HistoricalMonthDataset[],
): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = months.map((m) => {
    const t = computeBranchMonthTotals(m, 'ALL', true);
    return {
      MonthKey: t.monthKey,
      Month: t.label,
      Source: t.isLiveMonth ? 'Live AERS' : t.source,
      ActiveOfficers: t.activeOfficerCount,
      TotalContracts: t.totalContracts,
      Below1Count: t.belowOneCount,
      Ratio90Pct: t.ratio90Pct,
      OpeningDebtor: t.openingDebtor,
      ClosingDebtor: t.closingDebtor,
      DebtorVariance: t.debtorVariance,
      OpeningNPL: t.openingNpl,
      ClosingNPL: t.closingNpl,
      NplVariance: t.nplVariance,
      Below3DueBudget: t.below3DueBudget,
      Below3Collection: t.below3Collection,
      Below3RatioPct: t.below3RatioPct,
      Below3Variance: t.below3Variance,
      DisbursementCases: t.disbursementCases,
      DisbursementFinanceAmount: t.disbursementFinanceAmount,
      MB: t.disbursementMb,
      FB: t.disbursementFb,
      TW: t.disbursementTw,
      Other: t.disbursementOther,
      Above2Count: t.above2Count,
      FullPaidCount: t.fullPaidCount,
      FullPaidRatioPct: t.fullPaidRatioPct,
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    'Branch Monthly Summary',
  );

  const officerRows: Record<string, unknown>[] = [];
  for (const m of months) {
    for (const o of m.officers) {
      if (!o.activeInMonth) continue;
      officerRows.push({
        MonthKey: m.monthKey,
        Month: m.label,
        Officer: o.officer,
        Department: o.department,
        Role: o.role,
        Status: o.employmentStatus === 'resigned' ? 'Resigned / Former' : 'Active',
        TotalContracts: o.totalContracts ?? '',
        Below1Count: o.belowOneCount ?? '',
        Ratio90Pct: o.ratio90Pct ?? '',
        OpeningDebtor: o.openingDebtor ?? '',
        ClosingDebtor: o.closingDebtor ?? '',
        DebtorVariance: o.debtorVariance ?? '',
        OpeningNPL: o.openingNpl ?? '',
        ClosingNPL: o.closingNpl ?? '',
        NplVariance: o.nplVariance ?? '',
        Below3DueBudget: o.below3DueBudget ?? '',
        Below3Collection: o.below3Collection ?? '',
        Below3RatioPct: o.below3RatioPct ?? '',
        Below3Variance: o.below3Variance ?? '',
        DisbursementCases: o.disbursementCases ?? '',
        DisbursementFinanceAmount: o.disbursementFinanceAmount ?? '',
        MB: o.disbursementMb ?? '',
        FB: o.disbursementFb ?? '',
        TW: o.disbursementTw ?? '',
        Other: o.disbursementOther ?? '',
        Above2Count: o.above2Count ?? '',
        FullPaidTotal: o.fullPaidTotalContracts ?? '',
        FullPaidCount: o.fullPaidCount ?? '',
        FullPaidRatioPct: o.fullPaidRatioPct ?? '',
      });
    }
  }
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(officerRows),
    'Officer Monthly Matrix',
  );

  XLSX.writeFile(
    wb,
    `WG_Product_Performance_Apr_Present_${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}
