import * as XLSX from 'xlsx';
import type {
  AersMetadata,
  AersRecord,
  AgeBucketDatum,
  AgeGroupEffortRow,
  BelowOneQuickWinItem,
  BelowThreeCollectionSnapshot,
  BelowThreeContractItem,
  BelowThreeOfficerRow,
  BelowThreeSubBucket,
  CompactContractSnapshot,
  BmAgeBucketDatum,
  BmDashboardBelowThreeExtracted,
  BmOfficerPerformanceRow,
  BorderlineAccountItem,
  BorderlineSaveAnalysis,
  ContractSituation,
  MonthlySnapshot,
  MrpActionCategory,
  MrpEnrichment,
  MrpPaymentMonth,
  OfficeTypeOfficerRow,
  OfficeTypeSummary,
  OfficerEffortSummaryRow,
  OfficerEvaluationRow,
  OpeningOfficerBaseline,
  Sheet2WatchlistRow,
  StaffAssignedContract,
  StaffDailySnapshotEntry,
  TrackedContract,
  WhatsAppLocationMatch,
  WorstCaseAccountItem,
  WorstCaseAnalysis,
} from '../types/recovery';

export interface MrpActionCodeOption {
  code: string;
  label: string;
  category: MrpActionCategory;
}

export const MRP_ACTION_CODE_GROUPS: {
  category: MrpActionCategory;
  options: MrpActionCodeOption[];
}[] = [
  {
    category: 'PLANNING',
    options: [
      { code: 'PLC', label: 'PLC - Call Borrower', category: 'PLANNING' },
      { code: 'PLV', label: 'PLV - Visit Borrower', category: 'PLANNING' },
      { code: 'REP', label: 'REP - Repossession', category: 'PLANNING' },
      { code: 'TRS', label: 'TRS - Reschedule', category: 'PLANNING' },
      { code: 'RFN', label: 'RFN - Refinance', category: 'PLANNING' },
    ],
  },
  {
    category: 'ACTIONS',
    options: [
      { code: 'CBR', label: 'CBR - Called Borrower', category: 'ACTIONS' },
      { code: 'CBP', label: 'CBP - Called & Obtained PTP', category: 'ACTIONS' },
      { code: 'VBR', label: 'VBR - Visited Borrower', category: 'ACTIONS' },
      { code: 'VGR', label: 'VGR - Visited Guarantor', category: 'ACTIONS' },
      { code: 'LET', label: 'LET - Demand Letter Sent', category: 'ACTIONS' },
      { code: 'ATH', label: 'ATH - Ready for Handover', category: 'ACTIONS' },
      { code: 'RPO', label: 'RPO - Vehicle Repossessed', category: 'ACTIONS' },
    ],
  },
  {
    category: 'FOLLOW-UP / CHALLENGES',
    options: [
      { code: 'PTP', label: 'PTP - Promise to Pay', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'BPT', label: 'BPT - Broken PTP', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'RPL', label: 'RPL - Repayment Plan Agreed', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'PAI', label: 'PAI - Fully Settled', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'NCH', label: 'NCH - House Locked', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'NCB', label: 'NCB - Not Available', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'REF', label: 'REF - Refused to Pay', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'WNP', label: 'WNP - No Capacity', category: 'FOLLOW-UP / CHALLENGES' },
      { code: 'SKP', label: 'SKP - Skipped', category: 'FOLLOW-UP / CHALLENGES' },
    ],
  },
];

export const CAMPAIGN_MONTHS: { monthKey: string; label: string }[] = [
  { monthKey: '2026-11', label: 'Nov 2026' },
  { monthKey: '2026-12', label: 'Dec 2026' },
  { monthKey: '2027-01', label: 'Jan 2027' },
  { monthKey: '2027-02', label: 'Feb 2027' },
  { monthKey: '2027-03', label: 'Mar 2027' },
];

export function stripOfficerPrefix(name?: string): string {
  return (name || '').replace(/^(ro|mo)\s*:\s*/i, '').trim();
}

export function isMarketingOfficeType(officeType?: string): boolean {
  const ot = (officeType || '').trim().toUpperCase();
  return (
    ot === 'MO' ||
    ot.startsWith('MO-') ||
    ot.startsWith('MO ') ||
    ot.startsWith('MO/') ||
    ot.includes('MARKETING')
  );
}

export function isRecoveryOfficeType(officeType?: string): boolean {
  const ot = (officeType || '').trim().toUpperCase();
  return (
    ot === 'RO' ||
    ot.startsWith('RO-') ||
    ot.startsWith('RO ') ||
    ot.startsWith('RO/') ||
    ot.includes('RECOVERY')
  );
}

export function getNormalizedOfficerRole(
  officeType?: string,
): 'RO' | 'MO' | 'OTHER' {
  if (isMarketingOfficeType(officeType)) return 'MO';
  if (isRecoveryOfficeType(officeType)) return 'RO';
  return 'OTHER';
}

export function getOfficerByOfficeType(rec: {
  officeType?: string;
  marketingOfficer?: string;
  recoveryOfficer?: string;
  ro?: string;
}): string {
  const mo = stripOfficerPrefix(rec.marketingOfficer);
  const ro = stripOfficerPrefix(rec.recoveryOfficer || rec.ro);
  const role = getNormalizedOfficerRole(rec.officeType);
  if (role === 'MO') {
    return mo || 'Unassigned MO';
  }
  if (role === 'RO') {
    return ro || 'Unassigned RO';
  }
  return ro || mo || 'Unassigned';
}

export interface BranchPortfolioTotals {
  totalContracts: number;
  belowOneCount: number;
  ratio90Pct: number;
  neededFor90: number;
  roOfficerCount: number;
  moOfficerCount: number;
  roContractsCount: number;
  moContractsCount: number;
  openingNplCount: number;
  closingNplCount: number;
  totalOpNpl: number;
  totalClosingNpl: number;
  nplBorderlineCount: number;
  isFromBmSnapshot: boolean;
}

export function getBranchPortfolioTotals(
  aersMeta: AersMetadata | null | undefined,
  aersRecords: AersRecord[] = [],
  selectedOfficer = 'ALL',
): BranchPortfolioTotals {
  const bm = aersMeta?.bmBranchSnapshot;
  const roPerf = bm?.roPerformance ?? [];
  const moPerf = bm?.moPerformance ?? [];
  const allBmOfficers = [...roPerf, ...moPerf];

  const roContractsCount = roPerf.reduce((s, o) => s + (Number(o.totalCount) || 0), 0);
  const moContractsCount = moPerf.reduce((s, o) => s + (Number(o.totalCount) || 0), 0);
  const ageBucketsSum = (bm?.ageBuckets ?? []).reduce(
    (s, b) => s + (Number(b.count) || 0),
    0,
  );
  const ageBucketsBelowOne =
    bm?.ageBuckets && bm.ageBuckets.length >= 2
      ? (Number(bm.ageBuckets[0]?.count) || 0) + (Number(bm.ageBuckets[1]?.count) || 0)
      : 0;

  if (selectedOfficer && selectedOfficer !== 'ALL') {
    const targetLower = selectedOfficer.trim().toLowerCase();
    const matchedBmRows = allBmOfficers.filter(
      (o) => o.officer.trim().toLowerCase() === targetLower,
    );
    const scopedAers = aersRecords.filter(
      (r) => getOfficerByOfficeType(r).trim().toLowerCase() === targetLower,
    );

    if (matchedBmRows.length > 0) {
      const totalContracts = matchedBmRows.reduce(
        (s, o) => s + (Number(o.totalCount) || 0),
        0,
      );
      const belowOneCount = matchedBmRows.reduce(
        (s, o) => s + (Number(o.belowOneCount) || 0),
        0,
      );
      const ratio90Pct =
        totalContracts > 0
          ? Math.round((belowOneCount / totalContracts) * 1000) / 10
          : 0;
      const neededFor90 = Math.max(
        0,
        Math.ceil(totalContracts * 0.9) - belowOneCount,
      );
      const totalOpNpl = matchedBmRows.reduce(
        (s, o) => s + (Number(o.opNpl) || 0),
        0,
      );
      const totalClosingNpl = matchedBmRows.reduce(
        (s, o) => s + (Number(o.closingNpl) || 0),
        0,
      );
      const hasBmCounts = matchedBmRows.every(
        (o) => typeof o.openingNplCount === 'number' && typeof o.closingNplCount === 'number',
      );
      const openingNplCount = hasBmCounts
        ? matchedBmRows.reduce((s, o) => s + (o.openingNplCount || 0), 0)
        : scopedAers.filter((r) => (r.opNpl || 0) > 0).length;
      const closingNplCount = hasBmCounts
        ? matchedBmRows.reduce((s, o) => s + (o.closingNplCount || 0), 0)
        : scopedAers.filter((r) => (r.npl || 0) > 0).length;

      return {
        totalContracts,
        belowOneCount,
        ratio90Pct,
        neededFor90,
        roOfficerCount: matchedBmRows.filter((o) => o.role === 'RO').length,
        moOfficerCount: matchedBmRows.filter((o) => o.role === 'MO').length,
        roContractsCount: matchedBmRows
          .filter((o) => o.role === 'RO')
          .reduce((s, o) => s + (o.totalCount || 0), 0),
        moContractsCount: matchedBmRows
          .filter((o) => o.role === 'MO')
          .reduce((s, o) => s + (o.totalCount || 0), 0),
        openingNplCount,
        closingNplCount,
        totalOpNpl,
        totalClosingNpl,
        nplBorderlineCount: scopedAers.length,
        isFromBmSnapshot: true,
      };
    }

    const totalContracts = scopedAers.length;
    const belowOneCount = scopedAers.filter((r) => (r.currentAge || 0) <= 1.0).length;
    const ratio90Pct =
      totalContracts > 0
        ? Math.round((belowOneCount / totalContracts) * 1000) / 10
        : 0;
    return {
      totalContracts,
      belowOneCount,
      ratio90Pct,
      neededFor90: Math.max(0, Math.ceil(totalContracts * 0.9) - belowOneCount),
      roOfficerCount: scopedAers.some((r) => getNormalizedOfficerRole(r.officeType) === 'RO') ? 1 : 0,
      moOfficerCount: scopedAers.some((r) => getNormalizedOfficerRole(r.officeType) === 'MO') ? 1 : 0,
      roContractsCount: scopedAers.filter((r) => getNormalizedOfficerRole(r.officeType) === 'RO').length,
      moContractsCount: scopedAers.filter((r) => getNormalizedOfficerRole(r.officeType) === 'MO').length,
      openingNplCount: scopedAers.filter((r) => (r.opNpl || 0) > 0).length,
      closingNplCount: scopedAers.filter((r) => (r.npl || 0) > 0).length,
      totalOpNpl: scopedAers.reduce((s, r) => s + (r.opNpl || 0), 0),
      totalClosingNpl: scopedAers.reduce((s, r) => s + (r.npl || 0), 0),
      nplBorderlineCount: scopedAers.length,
      isFromBmSnapshot: false,
    };
  }

  const roMoSum = roContractsCount + moContractsCount;
  const metaFullFallback =
    (aersMeta?.totalContractsCount || aersRecords.length) +
    (aersMeta?.excludedRegularCount || 0);
  const totalContracts =
    (bm?.totalContracts && bm.totalContracts > 0 ? bm.totalContracts : 0) ||
    (roMoSum > 0 ? roMoSum : 0) ||
    (ageBucketsSum > 0 ? ageBucketsSum : 0) ||
    metaFullFallback ||
    aersRecords.length;

  const officersBelowOneSum = allBmOfficers.reduce(
    (s, o) => s + (Number(o.belowOneCount) || 0),
    0,
  );
  const belowOneCount =
    (bm?.belowOneCount !== undefined && bm.belowOneCount > 0
      ? bm.belowOneCount
      : 0) ||
    (ageBucketsBelowOne > 0 ? ageBucketsBelowOne : 0) ||
    (officersBelowOneSum > 0 ? officersBelowOneSum : 0) ||
    aersRecords.filter((r) => (r.currentAge || 0) <= 1.0).length;

  const ratio90Pct =
    bm?.ratio90Pct && bm.ratio90Pct > 0
      ? bm.ratio90Pct
      : totalContracts > 0
        ? Math.round((belowOneCount / totalContracts) * 1000) / 10
        : 0;
  const neededFor90 = Math.max(
    0,
    Math.ceil(totalContracts * 0.9) - belowOneCount,
  );

  const openingNplCount =
    bm?.openingNplCount ??
    aersRecords.filter((r) => (r.opNpl || 0) > 0).length;
  const closingNplCount =
    bm?.closingNplCount ??
    aersRecords.filter((r) => (r.npl || 0) > 0).length;
  const totalOpNpl =
    bm?.totalOpNpl ??
    (allBmOfficers.length > 0
      ? allBmOfficers.reduce((s, o) => s + (o.opNpl || 0), 0)
      : aersRecords.reduce((s, r) => s + (r.opNpl || 0), 0));
  const totalClosingNpl =
    bm?.totalClosingNpl ??
    (allBmOfficers.length > 0
      ? allBmOfficers.reduce((s, o) => s + (o.closingNpl || 0), 0)
      : aersRecords.reduce((s, r) => s + (r.npl || 0), 0));

  return {
    totalContracts,
    belowOneCount,
    ratio90Pct,
    neededFor90,
    roOfficerCount: roPerf.length,
    moOfficerCount: moPerf.length,
    roContractsCount,
    moContractsCount,
    openingNplCount,
    closingNplCount,
    totalOpNpl,
    totalClosingNpl,
    nplBorderlineCount: aersRecords.length,
    isFromBmSnapshot: Boolean(bm && (roMoSum > 0 || ageBucketsSum > 0 || (bm.totalContracts ?? 0) > 0)),
  };
}

export function isWorstCategory(
  nplReason?: string,
  worstCaseProduct?: string,
): boolean {
  const r = (nplReason || '').trim().toUpperCase();
  if (r === 'W' || /^W[\s/:-]|^WORST\b/i.test(r)) return true;
  const p = (worstCaseProduct || '').trim().toUpperCase();
  if (p === 'W' || /^WORST\b/i.test(p)) return true;
  return false;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface SystemActiveDateTime {
  isoTimestamp: string;
  systemDate: string;
  systemTime: string;
  systemTime12h: string;
  systemDateTime: string;
  displayLabel: string;
  timeZone: string;
}

export function captureSystemActiveDateTime(
  now: Date = new Date(),
): SystemActiveDateTime {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh24 = now.getHours();
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');

  const systemDate = `${y}-${m}-${d}`;
  const systemTime = `${String(hh24).padStart(2, '0')}:${mm}:${ss}`;
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const systemTime12h = `${String(hh12).padStart(2, '0')}:${mm}:${ss} ${ampm}`;
  const systemDateTime = `${systemDate} ${systemTime}`;
  const displayLabel = `${systemDate} · ${systemTime12h}`;

  let timeZone = 'Local';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    timeZone = 'Local';
  }

  return {
    isoTimestamp: now.toISOString(),
    systemDate,
    systemTime,
    systemTime12h,
    systemDateTime,
    displayLabel,
    timeZone,
  };
}

export function formatCurrencyRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe % 1) >= 0.005;
  return `Rs. ${safe.toLocaleString('en-LK', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

export function getDaysRemainingTo30th(referenceDate = new Date()): number {
  const day = referenceDate.getDate();
  if (day <= 30) {
    return 30 - day;
  }
  return 0;
}

export function getMonth30thLabel(referenceDate = new Date()): string {
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${monthNames[referenceDate.getMonth()]} 30`;
}

export function isCrossing91DpdCritical(contract: TrackedContract): boolean {
  return contract.actualDpd < 91 && contract.monthEndForecastDpd >= 91;
}

export function isCurrentNplAccount(rec: {
  npl: number;
  actualDpd: number;
}): boolean {
  return (rec.npl || 0) > 0 || (rec.actualDpd || 0) >= 91;
}

export function getCapitalNplExposure(rec: {
  npl?: number;
  opNpl?: number;
  capitalOutstanding?: number;
  opCapitalOutstanding?: number;
  capitalArrears?: number;
  closingDebtor?: number;
}): number {
  if ((rec.npl || 0) > 0) return rec.npl || 0;
  const cap =
    (rec.capitalOutstanding || rec.opCapitalOutstanding || 0) +
    (rec.capitalArrears || 0);
  if (cap > 0) return cap;
  if ((rec.opNpl || 0) > 0) return rec.opNpl || 0;
  return rec.closingDebtor || 0;
}

export function getSavedNplCapitalValue(rec: {
  nplSavedAmount?: number;
  opNpl?: number;
  capitalOutstanding?: number;
  opCapitalOutstanding?: number;
  capitalArrears?: number;
  closingDebtor?: number;
}): number {
  if ((rec.nplSavedAmount || 0) > 0) return rec.nplSavedAmount || 0;
  if ((rec.opNpl || 0) > 0) return rec.opNpl || 0;
  const cap =
    (rec.opCapitalOutstanding || rec.capitalOutstanding || 0) +
    (rec.capitalArrears || 0);
  if (cap > 0) return cap;
  return rec.closingDebtor || 0;
}

export function isNplSavedAccount(rec: {
  currentSituation?: ContractSituation;
  opNpl?: number;
  opAge?: number;
  npl?: number;
  actualDpd: number;
  monthEndForecastDpd?: number;
  totalCollection?: number;
  lastPaidAmount?: number;
}): boolean {
  if (
    (rec.npl || 0) > 0 ||
    (rec.actualDpd || 0) >= 91 ||
    (rec.monthEndForecastDpd || 0) >= 91
  ) {
    return false;
  }
  if (rec.currentSituation === 'NPL SAVED') return true;

  if ((rec.opNpl || 0) > 0) {
    return true;
  }

  const forecast = rec.monthEndForecastDpd ?? 0;
  const hasPaymentOrSafeForecast =
    (rec.totalCollection || 0) > 0 ||
    (rec.lastPaidAmount || 0) > 0 ||
    forecast < 80;
  return (
    (rec.opAge || 0) >= 2.01 &&
    (rec.opAge || 0) < 3.0 &&
    forecast < 91 &&
    hasPaymentOrSafeForecast
  );
}

export function isFallenNplAccount(rec: {
  opNpl: number;
  opAge?: number;
  npl: number;
  actualDpd: number;
}): boolean {
  return (
    (rec.opNpl || 0) === 0 &&
    (rec.opAge || 0) < 3.0 &&
    ((rec.npl || 0) > 0 || (rec.actualDpd || 0) >= 91)
  );
}

export function isForecastedBorderAccount(rec: {
  opNpl?: number;
  opAge?: number;
}): boolean {
  return (
    (rec.opNpl || 0) === 0 &&
    (rec.opAge || 0) >= 2.01 &&
    (rec.opAge || 0) < 3.0
  );
}

export function isMovedToNplAccount(rec: {
  opNpl?: number;
  opAge?: number;
  npl?: number;
  actualDpd?: number;
}): boolean {
  return (
    (rec.opNpl || 0) === 0 &&
    (rec.opAge || 0) >= 2.01 &&
    (rec.opAge || 0) < 3.0 &&
    ((rec.npl || 0) > 0 || (rec.actualDpd || 0) >= 91)
  );
}

export function isBorderlineNplAccount(
  rec: {
    currentSituation?: ContractSituation;
    actualDpd: number;
    opAge: number;
    currentAge?: number;
    monthEndForecastDpd: number;
    opNpl?: number;
    npl?: number;
    totalCollection?: number;
    lastPaidAmount?: number;
    mrp?: MrpEnrichment;
  },
  mrpOverride?: MrpEnrichment,
): boolean {
  if ((rec.actualDpd || 0) >= 91 || (rec.npl || 0) > 0) return false;
  if (rec.currentSituation === 'NPL SAVED') return false;
  if (
    isNplSavedAccount(rec) &&
    (rec.actualDpd || 0) < 61 &&
    (rec.currentAge || 0) < 2.01
  ) {
    return false;
  }
  const mrp = mrpOverride ?? rec.mrp;
  return (
    (rec.monthEndForecastDpd || 0) >= 80 ||
    (rec.actualDpd || 0) >= 61 ||
    ((rec.currentAge || 0) >= 2.01 && (rec.currentAge || 0) < 3.0) ||
    Boolean(mrp?.borderNpl) ||
    ((rec.opAge || 0) >= 2.01 && (rec.monthEndForecastDpd || 0) >= 80)
  );
}

export function isEligibleNplOrBorderline(
  rec: {
    npl: number;
    opNpl: number;
    actualDpd: number;
    opAge: number;
    currentAge?: number;
    monthEndForecastDpd: number;
    mrp?: MrpEnrichment;
  },
  mrpOverride?: MrpEnrichment,
): boolean {
  const mrp = mrpOverride ?? rec.mrp;
  if (
    (rec.opAge || 0) <= 1.0 &&
    (rec.currentAge || 0) <= 1.0 &&
    (rec.npl || 0) === 0 &&
    (rec.opNpl || 0) === 0 &&
    (rec.monthEndForecastDpd || 0) < 80 &&
    (rec.actualDpd || 0) < 31 &&
    !mrp?.borderNpl
  ) {
    return false;
  }

  return (
    (rec.npl || 0) > 0 ||
    (rec.opNpl || 0) > 0 ||
    (rec.currentAge || 0) > 1.0 ||
    (rec.opAge || 0) >= 2.01 ||
    (rec.actualDpd || 0) >= 61 ||
    (rec.monthEndForecastDpd || 0) >= 80 ||
    Boolean(mrp?.borderNpl)
  );
}

export function isWithin4DaysOf91Dpd(
  contract: TrackedContract,
  referenceDate = new Date(),
): boolean {
  if (contract.actualDpd >= 91) return false;
  const daysTo91 = 91 - contract.actualDpd;
  const daysTo30th = getDaysRemainingTo30th(referenceDate);
  const crossesBeforeMonthEnd =
    contract.monthEndForecastDpd >= 91 && daysTo30th <= 4;
  return daysTo91 <= 4 || crossesBeforeMonthEnd;
}

export function isBrokenPromiseToPay(
  contract: TrackedContract,
  todayISO = getTodayISO(),
): boolean {
  if (contract.currentSituation === 'NPL SAVED' || contract.currentSituation === 'Settled') {
    return false;
  }
  if (!contract.ppDate) return false;
  if (contract.ppDate >= todayISO) return false;
  if (!contract.lastPayDate) return true;
  if (!contract.visitDate) return contract.lastPayDate < contract.ppDate;
  return contract.lastPayDate < contract.visitDate;
}

export function isTodayPromiseToPay(
  contract: TrackedContract,
  todayISO = getTodayISO(),
): boolean {
  return Boolean(contract.ppDate && contract.ppDate === todayISO);
}

export function isPendingHandOver(
  contract: TrackedContract,
  todayISO = getTodayISO(),
): boolean {
  if (contract.currentSituation === 'Settled') return false;
  return Boolean(contract.handOverDate && contract.handOverDate <= todayISO);
}

export function normalizeContractNo(value: string): string {
  return value.trim().toUpperCase();
}

export function normalizeVehicleNo(value: string): string {
  const cleaned = value
    .toUpperCase()
    .replace(/^(WP|CP|SP|NP|EP|NW|NC|SG|UVA)\s+/i, '')
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '');
  const match = cleaned.match(/^([A-Z]{1,3}|[0-9]{2,3})-?([0-9]{4})$/);
  if (match) {
    return `${match[1]}-${match[2]}`;
  }
  return cleaned;
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').replace(/Rs\.?/gi, '').trim();
    if (!cleaned || cleaned === '-') return 0;
    if (/^\(.*\)$/.test(cleaned)) {
      const neg = Number(cleaned.slice(1, -1));
      return Number.isFinite(neg) ? -neg : 0;
    }
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

export function normalizeDateToIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 1000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(val).replace(/\u00A0/g, ' ').trim();
  if (!str || str === '-' || str.toLowerCase() === 'null' || str.toLowerCase() === 'n/a') {
    return '';
  }

  const isoMatch = str.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const mmmMatch = str.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/,]*(\d{2,4})/);
  if (mmmMatch) {
    const day = Number(mmmMatch[1]);
    const monthNum = MONTH_NAME_MAP[mmmMatch[2].toLowerCase()];
    let yearNum = Number(mmmMatch[3]);
    if (yearNum < 100) {
      yearNum = yearNum < 80 ? 2000 + yearNum : 1900 + yearNum;
    }
    if (monthNum && day >= 1 && day <= 31 && yearNum >= 1900) {
      return `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const mdyTextMatch = str.match(/^([A-Za-z]{3,9})[-\s/]+(\d{1,2})[-\s/,]*(\d{2,4})/);
  if (mdyTextMatch) {
    const monthNum = MONTH_NAME_MAP[mdyTextMatch[1].toLowerCase()];
    const day = Number(mdyTextMatch[2]);
    let yearNum = Number(mdyTextMatch[3]);
    if (yearNum < 100) {
      yearNum = yearNum < 80 ? 2000 + yearNum : 1900 + yearNum;
    }
    if (monthNum && day >= 1 && day <= 31 && yearNum >= 1900) {
      return `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyMatch) {
    let yearNum = Number(dmyMatch[3]);
    if (yearNum < 100) {
      yearNum = yearNum < 80 ? 2000 + yearNum : 1900 + yearNum;
    }
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${yearNum}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return str;
}

function parseExcelDate(val: unknown): string {
  return normalizeDateToIso(val);
}

export function getActiveReportMonthKey(aersMeta?: AersMetadata | null): string {
  if (aersMeta?.excelPrintedDateTime) {
    const iso = normalizeDateToIso(aersMeta.excelPrintedDateTime);
    if (/^\d{4}-\d{2}/.test(iso)) return iso.slice(0, 7);
  }
  if (aersMeta?.systemDate && /^\d{4}-\d{2}/.test(aersMeta.systemDate)) {
    return aersMeta.systemDate.slice(0, 7);
  }
  if (aersMeta?.uploadedAt && /^\d{4}-\d{2}/.test(aersMeta.uploadedAt)) {
    return aersMeta.uploadedAt.slice(0, 7);
  }
  return getTodayISO().slice(0, 7);
}

export function isContractPaidInMonth(params: {
  lastPayDate?: string;
  totalCollection?: number;
  lastPaidAmount?: number;
  selectedMonth: string;
  activeReportMonth?: string;
  mrp?: MrpEnrichment;
}): boolean {
  const {
    lastPayDate,
    totalCollection = 0,
    lastPaidAmount = 0,
    selectedMonth,
    activeReportMonth,
    mrp,
  } = params;

  const iso = normalizeDateToIso(lastPayDate);
  const hasExplicitMonth = Boolean(iso && /^\d{4}-\d{2}/.test(iso));
  if (hasExplicitMonth && iso.slice(0, 7) === selectedMonth) {
    return true;
  }

  if (mrp?.paymentPattern?.length && /^\d{4}-\d{2}$/.test(selectedMonth)) {
    const slotMatch = mrp.paymentPattern.find(
      (p) => p.dateKey.slice(0, 7) === selectedMonth && p.status === 'PAID',
    );
    if (slotMatch) return true;
  }

  if (hasExplicitMonth) {
    return false;
  }

  const isReportMonth = !activeReportMonth || activeReportMonth === selectedMonth;
  if (isReportMonth && (totalCollection > 0 || lastPaidAmount > 0)) {
    return true;
  }

  return false;
}

export function buildCompactContractSnapshot(
  rec: AersRecord,
): CompactContractSnapshot {
  const round2 = (n: number) =>
    Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  return {
    c: (rec.cusName || '').trim(),
    oa: round2(rec.opAge || 0),
    ca: round2(rec.currentAge || 0),
    od: Math.round(rec.opBalDebtor || 0),
    cd: Math.round(rec.closingDebtor || 0),
    du: Math.round(rec.currentMonthDue || rec.dueBudgetMonth || 0),
    co: Math.round(rec.totalCollection || 0),
    lp: normalizeDateToIso(rec.lastPayDate),
    la: Math.round(rec.lastPaidAmount || 0),
    dp: Math.round(rec.actualDpd || 0),
    np: Math.round(rec.npl || 0),
    ...(rec.opNpl ? { on: Math.round(rec.opNpl) } : {}),
    ae: Math.round(rec.assignOfficerEfforts || 0),
    te: Math.round(rec.totalEfforts || 0),
    ...(rec.nplReason ? { nr: rec.nplReason } : {}),
    ...(rec.worstCaseProduct ? { wp: rec.worstCaseProduct } : {}),
    ...(rec.currentStock ? { st: rec.currentStock } : {}),
    or: getOfficerByOfficeType(rec),
    ...(rec.recoveryOfficer ? { ro: rec.recoveryOfficer } : {}),
    ...(rec.marketingOfficer ? { mo: rec.marketingOfficer } : {}),
    ...(rec.officeType ? { ot: rec.officeType } : {}),
  };
}

export interface ParsedAersResult {
  records: AersRecord[];
  metadata: AersMetadata;
  mrpMap?: Map<string, MrpEnrichment>;
  compactAllContracts?: Record<string, CompactContractSnapshot>;
  watchlistImports?: Sheet2WatchlistRow[];
  isMultiSheetWorkbook?: boolean;
  excludedRegularContractNos?: string[];
  excelOfficerOpeningBaseline?: OpeningOfficerBaseline;
}

const STANDARD_AERS_HEADERS = [
  'no',
  'contract_no',
  'cus_name',
  'contract_date',
  'op_age',
  'current_age',
  'op_bal_debtor',
  'closing_debtor',
  'due_budget_month',
  'current_month_due',
  'total_collection',
  'cash_coll',
  'capital_outstanding',
  'interest in suspense',
  'actual_dpd',
  'month_end_forecast_dpd',
  'min_amount_to_reverse_npl',
  'op npl',
  'npl',
  'next_due_date',
  'last_pay_date',
  'last_paid_amount',
  'contract_status',
  'recovery_status',
  'marketing_officer',
  'recovery_officer',
  'finance_amount',
  'current_stock',
  'department',
  'address',
  'mobile_no',
  'op capital outstanding',
  'npl reason',
  'worst case related product',
  'office type',
  'current rc',
  'total efforts',
  'assign officer efforts',
];

function parseAersRows(
  rows: unknown[][],
  fileName: string,
): ParsedAersResult {
  if (rows.length === 0) {
    throw new Error('No rows found in the provided AERS data.');
  }

  let excelPrintedDateTime = '';
  for (let r = 0; r < Math.min(6, rows.length); r++) {
    const joined = (rows[r] || []).map((c) => String(c ?? '')).join(' ');
    const match = joined.match(
      /Printed\s+Date\s+and\s+Time\s*:?\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/i,
    );
    if (match) {
      excelPrintedDateTime = match[1].trim();
      break;
    }
  }
  const activeSys = captureSystemActiveDateTime();
  const printedDateTime = activeSys.systemDateTime;

  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(15, rows.length); r++) {
    const cells = (rows[r] || []).map((c) =>
      String(c ?? '').trim().toUpperCase().replace(/\s+/g, ' '),
    );
    if (
      cells.some(
        (h) =>
          h === 'CONTRACT_NO' ||
          h === 'CONTRACT NO' ||
          h === 'CONTRACT NO. LINK' ||
          h === 'CONTRACT NO LINK' ||
          h === 'CONTRACT_NO_LINK' ||
          h === 'CONTRACT NUMBER',
      )
    ) {
      headerRowIdx = r;
      break;
    }
  }

  let dataStartIdx = headerRowIdx + 1;
  let rawHeaders: string[];

  if (headerRowIdx >= 0) {
    rawHeaders = (rows[headerRowIdx] || []).map((h) =>
      String(h ?? '')
        .replace(/[\s\u00A0\r\n]+/g, ' ')
        .trim()
        .toLowerCase(),
    );
  } else {
    const firstRow = rows[0] || [];
    const col0 = String(firstRow[0] ?? '').trim();
    const looksLikeContractInCol0 = /^[A-Z]{2,}[0-9]{4,}$/i.test(col0);
    rawHeaders = looksLikeContractInCol0
      ? STANDARD_AERS_HEADERS.slice(1)
      : STANDARD_AERS_HEADERS;
    dataStartIdx = 0;
  }

  const colIndex = new Map<string, number>();
  rawHeaders.forEach((h, idx) => {
    if (h && !colIndex.has(h)) colIndex.set(h, idx);
  });

  const getCell = (row: unknown[], ...keys: string[]): unknown => {
    for (const k of keys) {
      const idx = colIndex.get(k.toLowerCase());
      if (idx !== undefined && idx < row.length) {
        return row[idx];
      }
    }
    return '';
  };

  const lastPayRegexIdx = rawHeaders.findIndex((h) => /^last\s*pay(ment)?\s*date/.test(h));

  const recordsByContract = new Map<string, AersRecord>();
  for (let r = dataStartIdx; r < rows.length; r++) {
    const row = rows[r] || [];
    const contractCell = getCell(
      row,
      'contract_no',
      'contract no',
      'contract no. link',
      'contract no link',
      'contract_no_link',
      'contract number',
    );
    const contractNoRaw = String(contractCell ?? '').trim();
    if (
      !contractNoRaw ||
      /^(grand\s*total|sub\s*total|subtotal|branch\s*total|total|summary|ro\s*total|mo\s*total)$/i.test(
        contractNoRaw,
      )
    ) {
      continue;
    }

    const rawOfficeType = String(
      getCell(
        row,
        'office type',
        'office_type',
        'officer type',
        'officer_type',
        'officer category',
        'ro/mo',
        'ro / mo',
        'ro_mo',
        'officer_role',
        'office',
      ) ?? '',
    ).trim();
    const normRole = getNormalizedOfficerRole(rawOfficeType);
    const canonicalOfficeType =
      normRole === 'RO' ? 'RO' : normRole === 'MO' ? 'MO' : rawOfficeType;

    const normalizedNo = extractContractNoFromMrpCell(contractNoRaw);
    if (!normalizedNo || normalizedNo.length < 5) continue;

    const record: AersRecord = {
      no: String(getCell(row, 'no') ?? '').trim(),
      contractNo: normalizedNo,
      cusName: String(getCell(row, 'cus_name', 'customer name', 'customer_name') ?? '').trim(),
      contractDate: parseExcelDate(getCell(row, 'contract_date', 'contract date')),
      opAge: parseNumeric(getCell(row, 'op_age', 'op age', 'opening age')),
      currentAge: parseNumeric(getCell(row, 'current_age', 'current age')),
      opBalDebtor: parseNumeric(
        getCell(row, 'op_bal_debtor', 'op bal debtor', 'opening debtor', 'op debtor', 'op_debtor'),
      ),
      closingDebtor: parseNumeric(
        getCell(row, 'closing_debtor', 'closing debtor', 'debtor', 'cur debtor', 'current debtor'),
      ),
      dueBudgetMonth: parseNumeric(getCell(row, 'due_budget_month', 'due budget month', 'due budget')),
      currentMonthDue: parseNumeric(getCell(row, 'current_month_due', 'current month due', 'current due')),
      totalCollection: parseNumeric(getCell(row, 'total_collection', 'total collection')),
      cashColl: parseNumeric(getCell(row, 'cash_coll', 'cash coll')),
      capitalOutstanding: parseNumeric(getCell(row, 'capital_outstanding', 'capital outstanding')),
      capitalArrears: parseNumeric(
        getCell(row, 'capital_arrears', 'capital arrears', 'cap_arrears'),
      ),
      interestInSuspense: parseNumeric(getCell(row, 'interest in suspense', 'interest_in_suspense')),
      actualDpd: parseNumeric(getCell(row, 'actual_dpd', 'actual dpd', 'current dpd', 'dpd')),
      monthEndForecastDpd: parseNumeric(getCell(row, 'month_end_forecast_dpd', 'month end forecast dpd')),
      minAmountToReverseNpl: parseNumeric(
        getCell(row, 'min_amount_to_reverse_npl', 'min amount to reverse npl'),
      ),
      opNpl: parseNumeric(getCell(row, 'op npl', 'op_npl')),
      npl: parseNumeric(getCell(row, 'npl')),
      nextDueDate: parseExcelDate(getCell(row, 'next_due_date', 'next due date')),
      lastPayDate: parseExcelDate(
        getCell(
          row,
          'last_pay_date',
          'last pay date',
          'last payment date',
          'last_payment_date',
          'last paid date',
        ) || (lastPayRegexIdx >= 0 && lastPayRegexIdx < row.length ? row[lastPayRegexIdx] : ''),
      ),
      lastPaidAmount: parseNumeric(getCell(row, 'last_paid_amount', 'last paid amount')),
      contractStatus: String(getCell(row, 'contract_status', 'contract status') ?? '').trim(),
      recoveryStatus: String(getCell(row, 'recovery_status', 'recovery status') ?? '').trim(),
      marketingOfficer: stripOfficerPrefix(
        String(
          getCell(
            row,
            'marketing_officer',
            'marketing officer',
            'mo',
            'mo_name',
            'mo name',
          ) ?? '',
        ),
      ),
      recoveryOfficer: stripOfficerPrefix(
        String(
          getCell(
            row,
            'recovery_officer',
            'recovery officer',
            'ro',
            'ro_name',
            'ro name',
          ) ?? '',
        ),
      ),
      financeAmount: parseNumeric(getCell(row, 'finance_amount', 'finance amount')),
      currentStock: String(getCell(row, 'current_stock', 'current stock') ?? '').trim(),
      department: String(getCell(row, 'department') ?? '').trim(),
      address: String(getCell(row, 'address') ?? '').trim(),
      mobileNo: String(getCell(row, 'mobile_no', 'mobile no') ?? '').trim(),
      opCapitalOutstanding: parseNumeric(
        getCell(row, 'op capital outstanding', 'op_capital_outstanding'),
      ),
      nplReason: String(getCell(row, 'npl reason', 'npl_reason') ?? '').trim(),
      worstCaseProduct: String(
        getCell(row, 'worst case related product', 'worst_case_related_product') ?? '',
      ).trim(),
      officeType: canonicalOfficeType,
      currentRc: String(getCell(row, 'current rc', 'current_rc') ?? '').trim(),
      totalEfforts: parseNumeric(getCell(row, 'total efforts', 'total_efforts')),
      assignOfficerEfforts: parseNumeric(
        getCell(row, 'assign officer efforts', 'assign_officer_efforts'),
      ),
    };

    recordsByContract.set(normalizedNo, record);
  }
  const records: AersRecord[] = Array.from(recordsByContract.values());

  if (records.length === 0) {
    throw new Error(
      'No valid contract rows found. Ensure CONTRACT_NO column or standard AERS columns are included.',
    );
  }

  return {
    records,
    metadata: {
      fileName,
      printedDateTime,
      excelPrintedDateTime: excelPrintedDateTime || undefined,
      uploadedAt: activeSys.isoTimestamp,
      systemDate: activeSys.systemDate,
      systemTime: activeSys.systemTime,
      systemTimeZone: activeSys.timeZone,
      totalContractsCount: records.length,
      isSampleData: false,
    },
  };
}

const PAYMENT_MONTH_SLOTS: {
  month: MrpPaymentMonth['month'];
  dateKey: string;
  monthIndex: number;
}[] = [
  { month: 'Jan', dateKey: '2026-01-01', monthIndex: 1 },
  { month: 'Feb', dateKey: '2026-02-01', monthIndex: 2 },
  { month: 'Mar', dateKey: '2026-03-01', monthIndex: 3 },
  { month: 'Apr', dateKey: '2026-04-01', monthIndex: 4 },
  { month: 'May', dateKey: '2026-05-01', monthIndex: 5 },
  { month: 'Jun', dateKey: '2026-06-01', monthIndex: 6 },
  { month: 'Jul', dateKey: '2026-07-01', monthIndex: 7 },
  { month: 'Aug', dateKey: '2026-08-01', monthIndex: 8 },
  { month: 'Sep', dateKey: '2026-09-01', monthIndex: 9 },
  { month: 'Oct', dateKey: '2026-10-01', monthIndex: 10 },
];

function matchPaymentMonthSlot(
  headerCell: unknown,
): (typeof PAYMENT_MONTH_SLOTS)[number] | null {
  if (headerCell instanceof Date && !Number.isNaN(headerCell.getTime())) {
    const m = headerCell.getMonth() + 1;
    if (m >= 1 && m <= 10 && headerCell.getFullYear() >= 2026) {
      return PAYMENT_MONTH_SLOTS[m - 1] ?? null;
    }
  }
  if (typeof headerCell === 'number' && headerCell > 40000 && headerCell < 60000) {
    const parsed = XLSX.SSF.parse_date_code(headerCell);
    if (parsed && parsed.m >= 1 && parsed.m <= 10 && parsed.y >= 2026) {
      return PAYMENT_MONTH_SLOTS[parsed.m - 1] ?? null;
    }
  }
  const str = String(headerCell ?? '').trim();
  if (!str) return null;

  const isoMatch = str.match(/202[67][-/](0?[1-9]|1[0-2])(?:[-/]\d{1,2})?/);
  if (isoMatch) {
    const m = Number(isoMatch[1]);
    if (m >= 1 && m <= 10) return PAYMENT_MONTH_SLOTS[m - 1] ?? null;
  }

  const lower = str.toLowerCase();
  for (const slot of PAYMENT_MONTH_SLOTS) {
    if (
      lower === slot.month.toLowerCase() ||
      lower.startsWith(`${slot.month.toLowerCase()}-`) ||
      lower.startsWith(`${slot.month.toLowerCase()} `) ||
      lower.includes(`-${slot.month.toLowerCase()}`)
    ) {
      return slot;
    }
  }
  return null;
}

interface MrpSupplementalData {
  cusName?: string;
  lastPayDate?: string;
  lastPaidAmount?: number;
  currentAge?: number;
  opAge?: number;
  opBalDebtor?: number;
  closingDebtor?: number;
  dueBudgetMonth?: number;
  totalCollection?: number;
  actualDpd?: number;
  opNpl?: number;
  npl?: number;
  officeType?: string;
  marketingOfficer?: string;
  recoveryOfficer?: string;
  assignOfficerEfforts?: number;
  totalEfforts?: number;
}

function extractContractNoFromMrpCell(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const urlMatch = s.match(/contractNo=([A-Z0-9_-]+)/i);
  if (urlMatch) return normalizeContractNo(urlMatch[1]);
  const cleanToken = s.split(/\s+/)[0] || s;
  return normalizeContractNo(cleanToken);
}

function parseMrpSheet(rows: unknown[][]): {
  mrpMap: Map<string, MrpEnrichment>;
  supplementalMap: Map<string, MrpSupplementalData>;
} {
  const mrpMap = new Map<string, MrpEnrichment>();
  const supplementalMap = new Map<string, MrpSupplementalData>();
  if (rows.length === 0) return { mrpMap, supplementalMap };

  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    const cells = (rows[r] || []).map((c) =>
      String(c ?? '').trim().toUpperCase().replace(/\s+/g, ' '),
    );
    if (
      cells.some(
        (h) =>
          h === 'CONTRACT NO' ||
          h === 'CONTRACT_NO' ||
          h === 'CONTRACT NO. LINK' ||
          h === 'CONTRACT NO LINK' ||
          h === 'CONTRACT_NO_LINK',
      )
    ) {
      headerRowIdx = r;
      break;
    }
  }
  if (headerRowIdx < 0) return { mrpMap, supplementalMap };

  const rawHeaderCells = rows[headerRowIdx] || [];
  const headerIndex = new Map<string, number>();
  const paymentColMap = new Map<number, (typeof PAYMENT_MONTH_SLOTS)[number]>();

  rawHeaderCells.forEach((cell, idx) => {
    const norm = String(cell ?? '')
      .replace(/[\s\u00A0\r\n]+/g, ' ')
      .trim()
      .toLowerCase();
    if (norm && !headerIndex.has(norm)) {
      headerIndex.set(norm, idx);
    }
    const slot = matchPaymentMonthSlot(cell);
    if (slot) paymentColMap.set(idx, slot);
  });

  let mrpLastPayRegexIdx = -1;
  for (const [h, idx] of headerIndex.entries()) {
    if (/^last\s*pay(ment)?\s*date/.test(h)) {
      mrpLastPayRegexIdx = idx;
      break;
    }
  }

  const getCellRaw = (row: unknown[], ...keys: string[]): unknown => {
    for (const k of keys) {
      const idx = headerIndex.get(k.toLowerCase());
      if (idx !== undefined && idx < row.length) {
        const raw = row[idx];
        if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
          return raw;
        }
      }
    }
    return '';
  };

  const getVal = (row: unknown[], ...keys: string[]): string => {
    const raw = getCellRaw(row, ...keys);
    return String(raw ?? '').trim();
  };

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const contractRaw = getVal(
      row,
      'contract no. link',
      'contract no link',
      'contract_no_link',
      'contract no',
      'contract_no',
      'contract number',
    );
    if (!contractRaw || /^(total|grand\s*total|sub\s*total)$/i.test(contractRaw)) {
      continue;
    }
    const contractNo = extractContractNoFromMrpCell(contractRaw);
    if (!contractNo || contractNo.length < 5 || !/[A-Z0-9]{5,}/i.test(contractNo)) {
      continue;
    }

    const paymentByMonth = new Map<number, MrpPaymentMonth>();
    paymentColMap.forEach((slot, colIdx) => {
      const cell = colIdx < row.length ? row[colIdx] : '';
      const rawStr = String(cell ?? '').trim();
      const upper = rawStr.toUpperCase();
      let status: MrpPaymentMonth['status'] = 'EMPTY';
      let amount = 0;

      if (upper === 'NP' || upper === 'NOT PAID') {
        status = 'NP';
      } else if (rawStr !== '' && rawStr !== '-') {
        const num = parseNumeric(cell);
        if (num > 0) {
          status = 'PAID';
          amount = num;
        }
      }

      paymentByMonth.set(slot.monthIndex, {
        month: slot.month,
        dateKey: slot.dateKey,
        raw: rawStr,
        status,
        amount,
      });
    });

    const paymentPattern: MrpPaymentMonth[] = PAYMENT_MONTH_SLOTS.map(
      (slot) =>
        paymentByMonth.get(slot.monthIndex) ?? {
          month: slot.month,
          dateKey: slot.dateKey,
          raw: '',
          status: 'EMPTY',
          amount: 0,
        },
    );

    const nplCategory = getVal(row, 'npl category', 'npl_category');
    const borderRaw = getVal(
      row,
      'border npl',
      'border_npl',
      'borderline npl',
      'border npl flag',
    );
    const borderNorm = borderRaw.trim().toLowerCase();
    const borderFlagFromCol =
      Boolean(borderNorm) &&
      !['no', '0', 'false', '-', 'n', 'regular', 'performing'].includes(borderNorm);
    const borderFlagFromCategory = nplCategory.toLowerCase().includes('border');

    const rawLastPay =
      getCellRaw(
        row,
        'last payment date',
        'last pay date',
        'last_pay_date',
        'last_payment_date',
        'last paid date',
      ) || (mrpLastPayRegexIdx >= 0 && mrpLastPayRegexIdx < row.length ? row[mrpLastPayRegexIdx] : '');
    const lastPayIso = rawLastPay !== '' ? normalizeDateToIso(rawLastPay) : '';
    const rawCurrentAge = getCellRaw(row, 'current age', 'current_age');
    const rawOpAge = getCellRaw(row, 'op age', 'op_age', 'opening age', 'arrears age opening');

    // MRP Excel Columns AT ("DEBTOR") and AV ("OP Debtor")
    const rawOpDebtor = getCellRaw(
      row,
      'op debtor',
      'op_debtor',
      'op bal debtor',
      'op_bal_debtor',
      'opening debtor',
    );
    const rawClosingDebtor = getCellRaw(
      row,
      'debtor',
      'closing debtor',
      'closing_debtor',
      'current debtor',
    );

    const rawDue = getCellRaw(
      row,
      'due budget',
      'due budget month',
      'due_budget_month',
      'current due',
      'current month due',
      'current_month_due',
    );
    const rawColl = getCellRaw(row, 'total collection', 'total_collection');
    const rawLastPaid = getCellRaw(row, 'last paid amount', 'last_paid_amount', 'promised amount');
    const rawDpd = getCellRaw(row, 'current dpd', 'actual dpd', 'actual_dpd', 'dpd');
    const rawOpNpl = getCellRaw(row, 'op npl', 'op_npl');
    const rawNpl = getCellRaw(row, 'npl');
    const rawOffType = getVal(row, 'officer type', 'officer_type', 'office type', 'office_type');
    const rawMo = stripOfficerPrefix(getVal(row, 'marketing officer', 'marketing_officer'));
    const rawRo = stripOfficerPrefix(getVal(row, 'recovery officer', 'recovery_officer'));
    const rawAssignEff = getCellRaw(row, 'assign officer efforts', 'assign_officer_efforts');
    const rawTotalEff = getCellRaw(row, 'total efforts', 'total_efforts');

    const opDebtorVal = rawOpDebtor !== '' ? parseNumeric(rawOpDebtor) : undefined;
    const closingDebtorVal = rawClosingDebtor !== '' ? parseNumeric(rawClosingDebtor) : undefined;
    const explicitCollVal = rawColl !== '' ? parseNumeric(rawColl) : undefined;

    // Estimate payment from (OP Debtor - DEBTOR) when explicit collection column is absent
    const derivedPaymentFromDebtor =
      opDebtorVal !== undefined && closingDebtorVal !== undefined && opDebtorVal > closingDebtorVal
        ? Math.round((opDebtorVal - closingDebtorVal) * 100) / 100
        : 0;
    const resolvedCollection =
      explicitCollVal !== undefined && explicitCollVal > 0
        ? explicitCollVal
        : derivedPaymentFromDebtor;

    const supEntry: MrpSupplementalData = {
      cusName: getVal(row, 'customer name', 'cus_name', 'customer_name') || undefined,
      lastPayDate: lastPayIso || undefined,
      lastPaidAmount:
        rawLastPaid !== '' ? parseNumeric(rawLastPaid) : derivedPaymentFromDebtor || undefined,
      currentAge: rawCurrentAge !== '' ? parseNumeric(rawCurrentAge) : undefined,
      opAge: rawOpAge !== '' ? parseNumeric(rawOpAge) : undefined,
      opBalDebtor: opDebtorVal,
      closingDebtor: closingDebtorVal,
      dueBudgetMonth: rawDue !== '' ? parseNumeric(rawDue) : undefined,
      totalCollection: resolvedCollection,
      actualDpd: rawDpd !== '' ? parseNumeric(rawDpd) : undefined,
      opNpl: rawOpNpl !== '' ? parseNumeric(rawOpNpl) : undefined,
      npl: rawNpl !== '' ? parseNumeric(rawNpl) : undefined,
      officeType: rawOffType
        ? getNormalizedOfficerRole(rawOffType) === 'OTHER'
          ? rawOffType
          : getNormalizedOfficerRole(rawOffType)
        : undefined,
      marketingOfficer: rawMo || undefined,
      recoveryOfficer: rawRo || undefined,
      assignOfficerEfforts: rawAssignEff !== '' ? parseNumeric(rawAssignEff) : undefined,
      totalEfforts: rawTotalEff !== '' ? parseNumeric(rawTotalEff) : undefined,
    };

    mrpMap.set(contractNo, {
      nplCategory,
      bucketMovement: getVal(row, 'bucket movement', 'bucket_movement'),
      impairmentStage: getVal(row, 'impairment stage', 'impairment_stage'),
      recoveryAttention: getVal(row, 'recovery attention', 'recovery_attention'),
      notPaidSummary: getVal(
        row,
        'not paid summ. fixed',
        'not paid summ fixed',
        'not paid summary',
      ),
      borderNpl: borderFlagFromCol || borderFlagFromCategory,
      borderNplLabel: borderRaw || (borderFlagFromCategory ? nplCategory : ''),
      paymentPattern,
      cusName: supEntry.cusName,
      lastPayDate: supEntry.lastPayDate,
      lastPaidAmount: supEntry.lastPaidAmount,
      currentAge: supEntry.currentAge,
      opAge: supEntry.opAge,
      opBalDebtor: supEntry.opBalDebtor,
      closingDebtor: supEntry.closingDebtor,
      dueBudgetMonth: supEntry.dueBudgetMonth,
      totalCollection: supEntry.totalCollection,
      actualDpd: supEntry.actualDpd,
      opNpl: supEntry.opNpl,
      npl: supEntry.npl,
    });

    supplementalMap.set(contractNo, supEntry);
  }

  return { mrpMap, supplementalMap };
}

function parseSheet2Watchlist(rows: unknown[][]): Sheet2WatchlistRow[] {
  const results: Sheet2WatchlistRow[] = [];
  if (rows.length === 0) return results;

  let headerRowIdx = -1;
  for (let r = 0; r < Math.min(6, rows.length); r++) {
    const cells = (rows[r] || []).map((c) =>
      String(c ?? '').trim().toUpperCase().replace(/\s+/g, ' '),
    );
    if (cells.includes('CONTRACT NO') || cells.includes('CONTRACT_NO')) {
      headerRowIdx = r;
      break;
    }
  }
  if (headerRowIdx < 0) return results;

  const headers = (rows[headerRowIdx] || []).map((c) =>
    String(c ?? '').trim().toLowerCase().replace(/\s+/g, ' '),
  );
  const idxMap = new Map<string, number>();
  headers.forEach((h, i) => {
    if (h) idxMap.set(h, i);
  });

  const getCell = (row: unknown[], ...keys: string[]): string => {
    for (const k of keys) {
      const idx = idxMap.get(k);
      if (idx !== undefined && idx < row.length) {
        return String(row[idx] ?? '').trim();
      }
    }
    return '';
  };

  const seen = new Set<string>();
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const contractRaw = getCell(row, 'contract no', 'contract_no');
    if (!contractRaw || contractRaw.toUpperCase() === 'TOTAL') continue;
    const contractNo = normalizeContractNo(contractRaw);
    if (seen.has(contractNo)) continue;
    seen.add(contractNo);

    results.push({
      no: getCell(row, 'no'),
      contractNo,
      name: getCell(row, 'name', 'cus_name', 'customer name'),
      ro: stripOfficerPrefix(
        getCell(row, 'ro', 'recovery_officer', 'recovery officer'),
      ),
    });
  }

  return results;
}

function parsePctValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    if (Math.abs(raw) <= 2.5) return Math.round(raw * 1000) / 10;
    return Math.round(raw * 10) / 10;
  }
  const str = String(raw).trim();
  if (!str || str === '-') return null;
  const hasPct = str.includes('%');
  const num = parseNumeric(str.replace(/%/g, ''));
  if (!Number.isFinite(num)) return null;
  if (!hasPct && Math.abs(num) > 0 && Math.abs(num) <= 2.5) {
    return Math.round(num * 1000) / 10;
  }
  return Math.round(num * 10) / 10;
}

function parseAmountWithMillionHint(raw: unknown, headerHint = ''): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const headerIsMillions = /\b(mn|million|rs\.?\s*m|\(m\)|\(mn\))\b/i.test(headerHint);
    if (headerIsMillions && Math.abs(raw) < 10_000) {
      return Math.round(raw * 1_000_000);
    }
    return Math.round(raw);
  }
  const str = String(raw).trim();
  if (!str || str === '-' || str === '—') return null;
  const isAccountingNeg = /^\(.*\)$/.test(str);
  const unwrapped = isAccountingNeg ? str.slice(1, -1).trim() : str;
  const hasMillionSuffix =
    /\b(mn|m|million)\b/i.test(unwrapped) || /[0-9]\s*m$/i.test(unwrapped);
  const headerIsMillions = /\b(mn|million|rs\.?\s*m|\(m\)|\(mn\))\b/i.test(headerHint);
  const cleaned = unwrapped
    .replace(/\b(rs\.?|lkr|mn|million)\b/gi, '')
    .replace(/m$/i, '')
    .trim();
  if (!/\d/.test(cleaned)) return null;
  const parsed = parseNumeric(cleaned);
  if (!Number.isFinite(parsed)) return null;
  const signed = isAccountingNeg ? -Math.abs(parsed) : parsed;
  if (hasMillionSuffix || headerIsMillions) {
    return Math.abs(signed) < 10_000 ? Math.round(signed * 1_000_000) : Math.round(signed);
  }
  return Math.round(signed);
}

function parseBmDashboardBelowThree(
  rows: unknown[][],
  sheetName: string,
  knownOfficers: Map<string, { officer: string; role: string }>,
): BmDashboardBelowThreeExtracted | undefined {
  if (!rows || rows.length === 0) return undefined;

  const BELOW3_REGEX =
    /(below\s*[-–_]?\s*3|b\s*[-–_/]?\s*3\s*(coll|target|due|age|bucket|summary|report)?|<\s*3(\.00?)?|\b0\s*[-–~]\s*2\.99\b|age\s*<\s*3|below\s+three)/i;

  const matchOfficer = (
    raw: string,
  ): { officer: string; role?: string; matchedKnown: boolean } | null => {
    const cleaned = stripOfficerPrefix(raw)
      .replace(/\s*\((ro|mo)\)\s*$/i, '')
      .replace(/^(ro|mo)\s*[-–:]\s*/i, '')
      .replace(/\s*[-–:]\s*(ro|mo)$/i, '')
      .trim();
    if (!cleaned || cleaned.length < 2) return null;
    const lower = cleaned.toLowerCase();
    const direct = knownOfficers.get(lower);
    if (direct) return { ...direct, matchedKnown: true };
    const compact = lower.replace(/[^a-z0-9]/g, '');
    for (const [k, val] of knownOfficers.entries()) {
      const kc = k.replace(/[^a-z0-9]/g, '');
      if (
        kc === compact ||
        (compact.length >= 4 && (kc.includes(compact) || compact.includes(kc)))
      ) {
        return { ...val, matchedKnown: true };
      }
    }
    return null;
  };

  interface ColMap {
    officerCol?: number;
    roleCol?: number;
    targetCol?: number;
    targetHint?: string;
    collectedCol?: number;
    collectedHint?: string;
    varianceCol?: number;
    varianceHint?: string;
    pctCol?: number;
    totalCountCol?: number;
    paidCountCol?: number;
    notPaidCountCol?: number;
    neededCountCol?: number;
    headerSpanRows: number;
  }

  const classifyHeaders = (
    headers: string[],
    headerSpanRows: number,
    minCol = 0,
  ): ColMap | null => {
    const map: ColMap = { headerSpanRows };
    let hits = 0;

    for (let c = minCol; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      const hl = h.toLowerCase();

      if (
        map.roleCol === undefined &&
        /^(office\s*type|officer\s*type|role|type|ro\s*\/\s*mo\s*type|category\s*type)$/i.test(
          hl,
        )
      ) {
        map.roleCol = c;
      } else if (
        map.officerCol === undefined &&
        /^(officer|ro|mo|ro\s*\/\s*mo|ro\s*&\s*mo|officer\s*name|name|staff|user|exec|executive|code|recovery\s*officer|marketing\s*officer|assigned\s*officer|ro\s*name|mo\s*name|category|description|particulars|branch)$/i.test(
          hl,
        )
      ) {
        map.officerCol = c;
      } else if (
        map.pctCol === undefined &&
        /(%|pct|ach\s*%|coll\s*%|eff\s*%|ratio|rate|achievement\s*%|%\s*ach|%\s*coll)/i.test(
          hl,
        ) &&
        !/not\s*paid|unpaid/i.test(hl)
      ) {
        map.pctCol = c;
        hits += 1;
      } else if (
        map.notPaidCountCol === undefined &&
        /(not\s*paid|unpaid|non\s*paid|pending\s*(acct|cont|no|cnt)|np\s*(acct|cont|cnt)?|^np$|not\s*paid\s*cont)/i.test(
          hl,
        ) &&
        !/amt|amount|rs|val|due|coll/i.test(hl)
      ) {
        map.notPaidCountCol = c;
        hits += 1;
      } else if (
        map.paidCountCol === undefined &&
        /(paid\s*(acct|cont|no|cnt)|^paid$|^paid\s*count$|paid\s*cont)/i.test(
          hl,
        ) &&
        !/not\s*paid|unpaid|amt|amount|rs|val/i.test(hl)
      ) {
        map.paidCountCol = c;
        hits += 1;
      } else if (
        map.neededCountCol === undefined &&
        /(need|req|bal\s*(acct|cont)|to\s*pay\s*(acct|cont)|rem\s*(acct|cont))/i.test(
          hl,
        ) &&
        !/amt|amount|rs|val/i.test(hl)
      ) {
        map.neededCountCol = c;
        hits += 1;
      } else if (
        map.totalCountCol === undefined &&
        /(total\s*(acct|cont|no|cnt)|no\.?\s*of\s*(cont|acct)|^accts?$|^contracts?$|^count$|^nos?\.?$|assigned)/i.test(
          hl,
        )
      ) {
        map.totalCountCol = c;
        hits += 1;
      } else if (
        map.varianceCol === undefined &&
        /(var|variance|bal\s*(to\s*coll|amt|due)?|^balance$|short|shortfall|gap|rem|remaining|diff|pending\s*amt|need\s*amt|to\s*be\s*coll)/i.test(
          hl,
        ) &&
        !/%|acct|cont|count/i.test(hl)
      ) {
        map.varianceCol = c;
        map.varianceHint = h;
        hits += 1;
      } else if (
        map.targetCol === undefined &&
        /(target|budget|collectible|due\s*budget|monthly\s*due|total\s*due|curr(ent)?\s*month\s*due|due\s*amt|due\s*amount|due\s*val|b\s*\/?\s*3\s*(target|due)|below\s*3\s*(target|due|budget)|<\s*3\s*(target|due)|^due(\s*\(.*\))?$|^plan$)/i.test(
          hl,
        ) &&
        !/%|acct|cont|count|variance|shortfall|balance|gap|not\s*paid|unpaid/i.test(hl) &&
        !(/\b(collection|collected|actual|received|recovered)\b/i.test(hl) && !/collectible/i.test(hl))
      ) {
        map.targetCol = c;
        map.targetHint = h;
        hits += 1;
      } else if (
        map.collectedCol === undefined &&
        /(collection|collected|actual|achiev|received|recovered|cash\s*coll|total\s*coll|b\s*\/?\s*3\s*coll|below\s*3\s*coll|<\s*3\s*coll|paid\s*amt|paid\s*amount|^coll(\s*\(.*\))?$)/i.test(
          hl,
        ) &&
        !/collectible|%|rate|ratio|eff|target|budget|variance|shortfall|balance|acct|cont|count|not\s*paid|unpaid/i.test(
          hl,
        )
      ) {
        map.collectedCol = c;
        map.collectedHint = h;
        hits += 1;
      }
    }

    if (map.targetCol !== undefined && map.collectedCol !== undefined && hits >= 2) {
      return map;
    }
    return null;
  };

  const detectHeaderCols = (
    row: unknown[],
    nextRow?: unknown[],
    minCol = 0,
  ): ColMap | null => {
    const singleHeaders = row.map((cell) =>
      String(cell ?? '').trim().replace(/\s+/g, ' '),
    );
    const singleMatch = classifyHeaders(singleHeaders, 1, minCol);
    if (singleMatch) return singleMatch;

    if (nextRow && nextRow.length > 0) {
      const maxLen = Math.max(row.length, nextRow.length);
      const mergedHeaders: string[] = [];
      let lastTop = '';
      for (let c = 0; c < maxLen; c++) {
        const top = String(row[c] ?? '').trim().replace(/\s+/g, ' ');
        const sub = String(nextRow[c] ?? '').trim().replace(/\s+/g, ' ');
        if (top) lastTop = top;
        const effectiveTop = top || (sub && lastTop && !BELOW3_REGEX.test(lastTop) ? lastTop : '');
        const combined =
          effectiveTop && sub && effectiveTop.toLowerCase() !== sub.toLowerCase()
            ? `${effectiveTop} ${sub}`
            : sub || top;
        mergedHeaders.push(combined);
      }
      const mergedMatch = classifyHeaders(mergedHeaders, 2, minCol);
      if (mergedMatch) return mergedMatch;
    }

    return null;
  };

  const extractRowLabel = (
    drow: unknown[],
    cols: ColMap,
    fallbackCol: number,
  ): string => {
    if (cols.officerCol !== undefined) {
      const direct = String(drow[cols.officerCol] ?? '').trim();
      if (direct && !/^\d+$/.test(direct)) return direct;
    }
    const startScan = fallbackCol > 1 ? Math.max(0, fallbackCol - 1) : 0;
    const maxScan = Math.min(
      drow.length - 1,
      Math.min(cols.targetCol ?? drow.length, cols.collectedCol ?? drow.length) - 1,
    );
    for (let c = startScan; c <= Math.max(startScan, maxScan); c++) {
      if (c === cols.roleCol) continue;
      const val = String(drow[c] ?? '').trim();
      if (val && !/^\d+(\.\d+)?$/.test(val)) return val;
    }
    return String(drow[fallbackCol] ?? '').trim();
  };

  let bestScore = -1;
  let bestTarget = 0;
  let bestCollected = 0;
  let bestVariance: number | null = null;
  let bestPct: number | null = null;
  let bestTotalCount: number | undefined;
  let bestPaidCount: number | undefined;
  let bestNotPaidCount: number | undefined;
  let bestNeededCount: number | undefined;
  let bestOfficers: BmDashboardBelowThreeExtracted['byOfficer'] = [];

  const anchorCells: { r: number; c: number; text: string; isBelow3Coll: boolean }[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const txt = String(row[c] ?? '').trim();
      if (txt && txt.length <= 140 && BELOW3_REGEX.test(txt)) {
        const isBelow3Coll = /coll|target|due|summary|report|performance|variance/i.test(txt);
        anchorCells.push({ r, c, text: txt, isBelow3Coll });
      }
    }
  }

  for (const anchor of anchorCells) {
    const bottomBonus = anchor.r >= Math.floor(rows.length * 0.45) ? 20 : 0;
    const titleBonus = anchor.isBelow3Coll ? 30 : 0;

    const minCol = anchor.c > 1 ? Math.max(0, anchor.c - 1) : 0;
    let tableFound = false;
    for (let hr = anchor.r; hr <= Math.min(rows.length - 1, anchor.r + 6); hr++) {
      const cols =
        detectHeaderCols(rows[hr] || [], rows[hr + 1], minCol) ??
        (minCol > 0 ? detectHeaderCols(rows[hr] || [], rows[hr + 1], 0) : null);
      if (!cols || cols.targetCol === undefined || cols.collectedCol === undefined) continue;

      tableFound = true;
      const localOfficers = new Map<
        string,
        BmDashboardBelowThreeExtracted['byOfficer'][number]
      >();
      let grandTotalRow: {
        target: number;
        collected: number;
        variance: number | null;
        pct: number | null;
        totCnt?: number;
        paidCnt?: number;
        npCnt?: number;
        needCnt?: number;
      } | null = null;
      let subTotalSumTarget = 0;
      let subTotalSumCollected = 0;
      let subTotalCount = 0;
      let activeSectionRole: 'RO' | 'MO' | undefined;

      let blankStreak = 0;
      const startDataRow = hr + cols.headerSpanRows;

      for (let dr = startDataRow; dr <= Math.min(rows.length - 1, startDataRow + 60); dr++) {
        const drow = rows[dr] || [];
        const rawLabel = extractRowLabel(drow, cols, anchor.c);
        const tVal = parseAmountWithMillionHint(drow[cols.targetCol], cols.targetHint);
        const cVal = parseAmountWithMillionHint(drow[cols.collectedCol], cols.collectedHint);

        if (!rawLabel && tVal === null && cVal === null) {
          blankStreak += 1;
          if (blankStreak >= 3) break;
          continue;
        }
        blankStreak = 0;

        if (tVal === null && cVal === null && rawLabel) {
          if (/^(ro|recovery\s*officers?)\b/i.test(rawLabel)) {
            activeSectionRole = 'RO';
            continue;
          }
          if (/^(mo|marketing\s*officers?)\b/i.test(rawLabel)) {
            activeSectionRole = 'MO';
            continue;
          }
        }

        if (
          (localOfficers.size > 0 || grandTotalRow !== null) &&
          tVal === null &&
          cVal === null &&
          /^(npl|worst|age\s*bucket|summary|ratio|90\s*ratio|incentive|remarks)/i.test(rawLabel)
        ) {
          break;
        }

        const isGrandTotalRow =
          /^(grand\s*total|branch\s*total|total\s*below\s*3|below\s*3\s*total|overall\s*total|all\s*branch|total)$/i.test(
            rawLabel.replace(/[:\-]+$/g, '').trim(),
          ) || /^(grand|branch)\s+total\b/i.test(rawLabel);

        const isSubTotalRow =
          !isGrandTotalRow &&
          /^(ro\s*total|mo\s*total|sub\s*total|subtotal|recovery\s*total|marketing\s*total|total\s*ro|total\s*mo)/i.test(
            rawLabel,
          );

        const vVal =
          cols.varianceCol !== undefined
            ? parseAmountWithMillionHint(drow[cols.varianceCol], cols.varianceHint)
            : null;
        const pVal = cols.pctCol !== undefined ? parsePctValue(drow[cols.pctCol]) : null;
        const totCnt =
          cols.totalCountCol !== undefined && /\d/.test(String(drow[cols.totalCountCol] ?? ''))
            ? Math.round(parseNumeric(drow[cols.totalCountCol]))
            : undefined;
        const paidCnt =
          cols.paidCountCol !== undefined && /\d/.test(String(drow[cols.paidCountCol] ?? ''))
            ? Math.round(parseNumeric(drow[cols.paidCountCol]))
            : undefined;
        const npCnt =
          cols.notPaidCountCol !== undefined && /\d/.test(String(drow[cols.notPaidCountCol] ?? ''))
            ? Math.round(parseNumeric(drow[cols.notPaidCountCol]))
            : undefined;
        const needCnt =
          cols.neededCountCol !== undefined && /\d/.test(String(drow[cols.neededCountCol] ?? ''))
            ? Math.round(parseNumeric(drow[cols.neededCountCol]))
            : undefined;

        if (isGrandTotalRow && tVal && tVal > 0 && cVal !== null && cVal >= 0) {
          if (!grandTotalRow || tVal >= grandTotalRow.target) {
            grandTotalRow = {
              target: tVal,
              collected: cVal,
              variance: vVal,
              pct: pVal,
              totCnt: totCnt && totCnt > 0 ? totCnt : undefined,
              paidCnt: paidCnt !== undefined && paidCnt >= 0 ? paidCnt : undefined,
              npCnt: npCnt !== undefined && npCnt >= 0 ? npCnt : undefined,
              needCnt: needCnt !== undefined && needCnt >= 0 ? needCnt : undefined,
            };
          }
          if (/grand|branch|overall|below\s*3/i.test(rawLabel)) {
            break;
          }
          continue;
        }

        if (isSubTotalRow && tVal && tVal > 0 && cVal !== null && cVal >= 0) {
          subTotalSumTarget += tVal;
          subTotalSumCollected += cVal;
          subTotalCount += 1;
          continue;
        }

        const isSectionDivider =
          /^(ro|mo|officer|recovery\s*officers?|marketing\s*officers?|name|age|bucket|\[[a-i]\])/i.test(
            rawLabel,
          );
        if (isSectionDivider) {
          if (/^(ro|recovery\s*officers?)/i.test(rawLabel)) activeSectionRole = 'RO';
          else if (/^(mo|marketing\s*officers?)/i.test(rawLabel)) activeSectionRole = 'MO';
          continue;
        }

        if (tVal !== null && tVal > 0 && cVal !== null && cVal >= 0 && rawLabel) {
          const explicitRoleCell =
            cols.roleCol !== undefined ? String(drow[cols.roleCol] ?? '').trim() : '';
          const explicitRoleNorm = getNormalizedOfficerRole(explicitRoleCell);
          const matchedOff = matchOfficer(rawLabel);
          const cleanName = matchedOff
            ? matchedOff.officer
            : stripOfficerPrefix(rawLabel)
                .replace(/\s*\((ro|mo)\)\s*$/i, '')
                .trim();

          const resolvedRole =
            explicitRoleNorm !== 'OTHER'
              ? explicitRoleNorm
              : activeSectionRole || matchedOff?.role;

          const looksLikeOfficerName =
            matchedOff !== null ||
            (cleanName.length >= 3 &&
              cleanName.length <= 36 &&
              /[a-zA-Z]{3,}/.test(cleanName) &&
              !/\b(total|below|above|zero|npl|age|dpd|target|budget|collection|variance|summary)\b/i.test(
                cleanName,
              ));

          if (looksLikeOfficerName) {
            const variance = Math.round(cVal - tVal);
            const pct =
              pVal !== null && pVal >= 0
                ? pVal
                : tVal > 0
                  ? Math.round((cVal / tVal) * 1000) / 10
                  : 0;
            const mapKey = `${(resolvedRole || 'ANY').toUpperCase()}::${cleanName.toLowerCase()}`;
            localOfficers.set(mapKey, {
              officer: cleanName,
              role: resolvedRole,
              targetAmount: tVal,
              collectedAmount: cVal,
              varianceAmount: variance,
              collectionPct: pct,
              totalCount: totCnt && totCnt > 0 ? totCnt : undefined,
              paidCount: paidCnt !== undefined && paidCnt >= 0 ? paidCnt : undefined,
              notPaidCount: npCnt !== undefined && npCnt >= 0 ? npCnt : undefined,
              contractsNeeded: needCnt !== undefined && needCnt >= 0 ? needCnt : undefined,
            });
          }
        }
      }

      const officersList = Array.from(localOfficers.values());
      const officerSumTarget = officersList.reduce((s, o) => s + o.targetAmount, 0);
      const officerSumCollected = officersList.reduce((s, o) => s + o.collectedAmount, 0);

      let candidateTarget = grandTotalRow?.target ?? 0;
      let candidateCollected = grandTotalRow?.collected ?? 0;
      let candidateVariance = grandTotalRow?.variance ?? null;
      let candidatePct = grandTotalRow?.pct ?? null;

      if (officersList.length >= 2 && officerSumTarget > candidateTarget * 1.15) {
        candidateTarget = officerSumTarget;
        candidateCollected = officerSumCollected;
        candidateVariance = null;
        candidatePct = null;
      } else if (candidateTarget === 0 && subTotalCount >= 1) {
        candidateTarget = subTotalSumTarget;
        candidateCollected = subTotalSumCollected;
      } else if (candidateTarget === 0 && officersList.length >= 1) {
        candidateTarget = officerSumTarget;
        candidateCollected = officerSumCollected;
      }

      if (candidateTarget > 0) {
        const candidateScore =
          titleBonus +
          bottomBonus +
          officersList.length * 10 +
          (grandTotalRow ? 25 : 0);

        if (
          candidateScore > bestScore ||
          (candidateScore === bestScore && candidateTarget > bestTarget)
        ) {
          bestScore = candidateScore;
          bestTarget = candidateTarget;
          bestCollected = candidateCollected;
          bestVariance = candidateVariance;
          bestPct = candidatePct;
          bestTotalCount = grandTotalRow?.totCnt;
          bestPaidCount = grandTotalRow?.paidCnt;
          bestNotPaidCount = grandTotalRow?.npCnt;
          bestNeededCount = grandTotalRow?.needCnt;
          bestOfficers = officersList;
        }
      }

      if (tableFound) break;
    }

    if (!tableFound) {
      for (let hr = anchor.r - 1; hr >= Math.max(0, anchor.r - 8); hr--) {
        const cols = detectHeaderCols(rows[hr] || [], rows[hr + 1]);
        if (!cols || cols.targetCol === undefined || cols.collectedCol === undefined) continue;

        const drow = rows[anchor.r] || [];
        const tVal = parseAmountWithMillionHint(drow[cols.targetCol], cols.targetHint);
        const cVal = parseAmountWithMillionHint(drow[cols.collectedCol], cols.collectedHint);
        if (tVal && tVal > 0 && cVal !== null && cVal >= 0) {
          const candidateScore = titleBonus + bottomBonus + 15;
          if (
            candidateScore > bestScore ||
            (candidateScore === bestScore && tVal > bestTarget)
          ) {
            bestScore = candidateScore;
            bestTarget = tVal;
            bestCollected = cVal;
            bestVariance =
              cols.varianceCol !== undefined
                ? parseAmountWithMillionHint(drow[cols.varianceCol], cols.varianceHint)
                : null;
            bestPct = cols.pctCol !== undefined ? parsePctValue(drow[cols.pctCol]) : null;
            const totCnt =
              cols.totalCountCol !== undefined
                ? Math.round(parseNumeric(drow[cols.totalCountCol]))
                : 0;
            const paidCnt =
              cols.paidCountCol !== undefined
                ? Math.round(parseNumeric(drow[cols.paidCountCol]))
                : 0;
            const npCnt =
              cols.notPaidCountCol !== undefined
                ? Math.round(parseNumeric(drow[cols.notPaidCountCol]))
                : 0;
            if (totCnt > 0) bestTotalCount = totCnt;
            if (paidCnt > 0) bestPaidCount = paidCnt;
            if (npCnt > 0) bestNotPaidCount = npCnt;
          }
        }
        break;
      }
    }

    let kvTarget = 0;
    let kvCollected = 0;
    let kvPct: number | null = null;
    for (let r = anchor.r; r <= Math.min(rows.length - 1, anchor.r + 10); r++) {
      const row = rows[r] || [];
      for (
        let c = Math.max(0, anchor.c - 2);
        c <= Math.min(row.length - 1, anchor.c + 12);
        c++
      ) {
        const lbl = String(row[c] ?? '').trim();
        if (!lbl || lbl.length > 60) continue;
        const ll = lbl.toLowerCase();

        const readAdjacentNum = (isPct = false): number | null => {
          const candidates = [row[c + 1], row[c + 2], rows[r + 1]?.[c]];
          for (const cand of candidates) {
            if (cand === undefined || cand === null || cand === '') continue;
            if (
              typeof cand === 'string' &&
              /[a-z]{3,}/i.test(cand) &&
              !/\b(rs|lkr|mn|million)\b/i.test(cand)
            ) {
              continue;
            }
            const parsed = isPct
              ? parsePctValue(cand)
              : parseAmountWithMillionHint(cand, lbl);
            if (parsed !== null && parsed !== 0) return parsed;
          }
          return null;
        };

        if (
          kvTarget === 0 &&
          /(target|budget|collectible|monthly\s*due|total\s*due|due\s*amt|below\s*3\s*(target|due)|^due$)/i.test(
            ll,
          ) &&
          !/%|actual|ach|count|acct|variance|shortfall/i.test(ll) &&
          !(/\b(collection|collected)\b/i.test(ll) && !/collectible/i.test(ll))
        ) {
          const v = readAdjacentNum(false);
          if (v && v > 0) kvTarget = v;
        } else if (
          kvCollected === 0 &&
          /(collection|collected|actual|achieved|total\s*coll|cash\s*coll|below\s*3\s*coll)/i.test(
            ll,
          ) &&
          !/collectible|%|target|budget|count|acct|variance|shortfall/i.test(ll)
        ) {
          const v = readAdjacentNum(false);
          if (v && v > 0) kvCollected = v;
        } else if (
          kvPct === null &&
          /(%|ach\s*%|coll\s*%|achievement|ratio)/i.test(ll)
        ) {
          const v = readAdjacentNum(true);
          if (v !== null && v > 0) kvPct = v;
        }
      }
    }
    if (kvTarget > 0 && kvCollected > 0) {
      const candidateScore = titleBonus + bottomBonus + 10;
      if (
        candidateScore > bestScore ||
        (candidateScore === bestScore && kvTarget > bestTarget)
      ) {
        bestScore = candidateScore;
        bestTarget = kvTarget;
        bestCollected = kvCollected;
        bestPct = kvPct;
      }
    }
  }

  const byOfficer = bestOfficers;
  if (bestTarget === 0 && byOfficer.length >= 2) {
    bestTarget = byOfficer.reduce((s, o) => s + o.targetAmount, 0);
    bestCollected = byOfficer.reduce((s, o) => s + o.collectedAmount, 0);
  }

  if (bestTarget > 1 && bestTarget < 500 && bestCollected >= 0 && bestCollected < 500) {
    bestTarget = Math.round(bestTarget * 1_000_000);
    bestCollected = Math.round(bestCollected * 1_000_000);
    if (bestVariance !== null && Math.abs(bestVariance) < 500) {
      bestVariance = Math.round(bestVariance * 1_000_000);
    }
    for (const o of byOfficer) {
      if (o.targetAmount > 0 && o.targetAmount < 500) {
        o.targetAmount = Math.round(o.targetAmount * 1_000_000);
        o.collectedAmount = Math.round(o.collectedAmount * 1_000_000);
        o.varianceAmount = o.collectedAmount - o.targetAmount;
      }
    }
  }

  if (bestTarget < 100_000) {
    return undefined;
  }

  const normalizedVariance = Math.round(bestCollected - bestTarget);
  const normalizedPct =
    bestPct !== null && bestPct > 0 && bestPct <= 200
      ? bestPct
      : bestTarget > 0
        ? Math.round((bestCollected / bestTarget) * 1000) / 10
        : 0;

  return {
    sheetName,
    targetAmount: Math.round(bestTarget),
    collectedAmount: Math.round(bestCollected),
    varianceAmount: normalizedVariance,
    collectionPct: normalizedPct,
    totalCount: bestTotalCount,
    paidCount: bestPaidCount,
    notPaidCount: bestNotPaidCount,
    contractsNeeded: bestNeededCount,
    byOfficer,
  };
}

interface BmDashboardOfficerOverride {
  officer: string;
  role: 'RO' | 'MO';
  totalCount?: number;
  belowOneCount?: number;
  dueBudget?: number;
  totalCollection?: number;
  opNpl?: number;
  closingNpl?: number;
}

interface BmDashboardPortfolioExtracted {
  totalContracts?: number;
  belowOneCount?: number;
  officerOverrides: BmDashboardOfficerOverride[];
}

function parseBmDashboardPortfolio(
  rows: unknown[][],
  knownOfficers: Map<string, { officer: string; role: 'RO' | 'MO' }>,
): BmDashboardPortfolioExtracted | undefined {
  if (!rows || rows.length === 0) return undefined;

  const overrides = new Map<string, BmDashboardOfficerOverride>();
  let detectedBranchTotal: number | undefined;
  let detectedBelowOne: number | undefined;

  const matchKnown = (
    raw: string,
    preferredRole?: 'RO' | 'MO',
  ): { officer: string; role: 'RO' | 'MO' } | null => {
    const cleaned = stripOfficerPrefix(raw)
      .replace(/\s*\((ro|mo)\)\s*$/i, '')
      .trim();
    if (!cleaned || cleaned.length < 2) return null;
    const lower = cleaned.toLowerCase();
    if (preferredRole) {
      const exactRole = knownOfficers.get(`${preferredRole}::${lower}`);
      if (exactRole) return exactRole;
    }
    const direct = knownOfficers.get(lower);
    if (direct) return direct;
    const compact = lower.replace(/[^a-z0-9]/g, '');
    for (const val of knownOfficers.values()) {
      const vc = val.officer.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (
        vc === compact ||
        (compact.length >= 4 && (vc.includes(compact) || compact.includes(vc)))
      ) {
        if (!preferredRole || val.role === preferredRole) return val;
      }
    }
    return null;
  };

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const cells = row.map((c) => String(c ?? '').trim());

    for (let c = 0; c < cells.length; c++) {
      const txt = cells[c];
      if (!txt) continue;
      const isRoHeader = /^(ro|recovery\s*officer|ro\s*name|recovery\s*officers?)$/i.test(txt);
      const isMoHeader = /^(mo|marketing\s*officer|mo\s*name|marketing\s*officers?)$/i.test(txt);
      if (!isRoHeader && !isMoHeader) continue;

      const prevBanner = String(rows[Math.max(0, r - 1)]?.[c] ?? '') + ' ' + String(rows[Math.max(0, r - 2)]?.[c] ?? '');
      if (/below\s*[-–_]?\s*3|b\s*\/?\s*3/i.test(prevBanner)) continue;

      const role: 'RO' | 'MO' = isMoHeader ? 'MO' : 'RO';
      let countCol = -1;
      let belowOneCol = -1;
      let dueCol = -1;
      let collCol = -1;
      let opNplCol = -1;
      let closeNplCol = -1;

      const maxScanCol = Math.min(cells.length - 1, c + 12);
      for (let hc = c + 1; hc <= maxScanCol; hc++) {
        const h = cells[hc].toLowerCase();
        if (!h) continue;
        if (countCol < 0 && /^(total\s*(acct|cont|no|cnt)|no\.?\s*of\s*(cont|acct)|accts?|contracts?|count|nos?\.?|assigned)$/i.test(h)) {
          countCol = hc;
        } else if (belowOneCol < 0 && /(below\s*1|<=?\s*1(\.00)?|0\s*[-~]\s*1)/i.test(h) && !/%|ratio/i.test(h)) {
          belowOneCol = hc;
        } else if (dueCol < 0 && /(due\s*budget|monthly\s*due|total\s*due|^due$)/i.test(h)) {
          dueCol = hc;
        } else if (collCol < 0 && /(total\s*coll|collection|^coll$)/i.test(h) && !/%|eff/i.test(h)) {
          collCol = hc;
        } else if (opNplCol < 0 && /(op\.?\s*npl|opening\s*npl)/i.test(h)) {
          opNplCol = hc;
        } else if (closeNplCol < 0 && /(clos(ing)?\s*npl|^npl$)/i.test(h)) {
          closeNplCol = hc;
        }
      }

      if (countCol < 0) continue;

      let blanks = 0;
      for (let dr = r + 1; dr <= Math.min(rows.length - 1, r + 30); dr++) {
        const drow = rows[dr] || [];
        const lbl = String(drow[c] ?? '').trim();
        const cntVal = drow[countCol];
        const hasCnt = /\d/.test(String(cntVal ?? ''));
        if (!lbl && !hasCnt) {
          blanks += 1;
          if (blanks >= 2) break;
          continue;
        }
        blanks = 0;
        if (/^(total|sub\s*total|grand\s*total|branch\s*total|ro\s*total|mo\s*total)/i.test(lbl)) {
          break;
        }
        const matched = matchKnown(lbl, role);
        if (!matched || !hasCnt) continue;
        const cntNum = Math.round(parseNumeric(cntVal));
        if (cntNum <= 0) continue;

        const key = `${role}::${matched.officer.toLowerCase()}`;
        const existing = overrides.get(key) ?? { officer: matched.officer, role };
        existing.totalCount = cntNum;
        if (belowOneCol >= 0 && /\d/.test(String(drow[belowOneCol] ?? ''))) {
          existing.belowOneCount = Math.round(parseNumeric(drow[belowOneCol]));
        }
        if (dueCol >= 0) {
          const v = parseAmountWithMillionHint(drow[dueCol], cells[dueCol]);
          if (v !== null && v > 0) existing.dueBudget = v;
        }
        if (collCol >= 0) {
          const v = parseAmountWithMillionHint(drow[collCol], cells[collCol]);
          if (v !== null && v >= 0) existing.totalCollection = v;
        }
        if (opNplCol >= 0) {
          const v = parseAmountWithMillionHint(drow[opNplCol], cells[opNplCol]);
          if (v !== null && v >= 0) existing.opNpl = v;
        }
        if (closeNplCol >= 0) {
          const v = parseAmountWithMillionHint(drow[closeNplCol], cells[closeNplCol]);
          if (v !== null && v >= 0) existing.closingNpl = v;
        }
        overrides.set(key, existing);
      }
    }

    for (let c = 0; c < cells.length; c++) {
      const lower = cells[c].toLowerCase();
      if (/^(branch\s*)?total\s*(active\s*)?(contracts?|accounts?|portfolio)$/.test(lower)) {
        for (const cand of [row[c + 1], row[c + 2], rows[r + 1]?.[c]]) {
          if (cand !== undefined && cand !== null && cand !== '' && /\d/.test(String(cand))) {
            const n = Math.round(parseNumeric(cand));
            if (n >= 50 && n <= 100_000) {
              detectedBranchTotal = n;
              break;
            }
          }
        }
      }
      if (/^(below\s*1|age\s*<=?\s*1(\.00)?)\s*(contracts?|accounts?|count)?$/.test(lower)) {
        for (const cand of [row[c + 1], row[c + 2], rows[r + 1]?.[c]]) {
          if (cand !== undefined && cand !== null && cand !== '' && /\d/.test(String(cand))) {
            const n = Math.round(parseNumeric(cand));
            if (n >= 10 && n <= 100_000) {
              detectedBelowOne = n;
              break;
            }
          }
        }
      }
    }
  }

  const list = Array.from(overrides.values());
  if (list.length === 0 && !detectedBranchTotal && !detectedBelowOne) {
    return undefined;
  }
  return {
    totalContracts: detectedBranchTotal,
    belowOneCount: detectedBelowOne,
    officerOverrides: list,
  };
}

function applyStrictNplUniverseFilter(
  baseResult: ParsedAersResult,
  mrpMap?: Map<string, MrpEnrichment>,
  watchlistImports?: Sheet2WatchlistRow[],
  bmDashboardBelowThree?: BmDashboardBelowThreeExtracted,
  bmDashboardPortfolio?: BmDashboardPortfolioExtracted,
  mrpSupplementalMap?: Map<string, MrpSupplementalData>,
): ParsedAersResult {
  const allRecords = baseResult.records;
  const ageBuckets = computeBmAgeBuckets(allRecords, []);
  let roPerformance = computeBmOfficerPerformance(allRecords, [], 'RO');
  let moPerformance = computeBmOfficerPerformance(allRecords, [], 'MO');

  if (bmDashboardPortfolio?.officerOverrides?.length) {
    const overrideMap = new Map<string, BmDashboardOfficerOverride>();
    for (const ov of bmDashboardPortfolio.officerOverrides) {
      overrideMap.set(`${ov.role}::${ov.officer.toLowerCase()}`, ov);
    }
    const applyOverride = (rows: BmOfficerPerformanceRow[]): BmOfficerPerformanceRow[] =>
      rows.map((row) => {
        const ov = overrideMap.get(`${row.role}::${row.officer.toLowerCase()}`);
        if (!ov) return row;
        const nextTotal = ov.totalCount ?? row.totalCount;
        const nextBelowOne = ov.belowOneCount ?? row.belowOneCount;
        const nextDue = ov.dueBudget ?? row.dueBudget;
        const nextColl = ov.totalCollection ?? row.totalCollection;
        const nextOpNpl = ov.opNpl ?? row.opNpl;
        const nextCloseNpl = ov.closingNpl ?? row.closingNpl;
        return {
          ...row,
          totalCount: nextTotal,
          belowOneCount: nextBelowOne,
          dueBudget: nextDue,
          totalCollection: nextColl,
          collectionEfficiencyPct:
            nextDue > 0 ? Math.round((nextColl / nextDue) * 1000) / 10 : row.collectionEfficiencyPct,
          opNpl: nextOpNpl,
          closingNpl: nextCloseNpl,
          netNplVariance: nextCloseNpl - nextOpNpl,
          ratio90Pct:
            nextTotal > 0 ? Math.round((nextBelowOne / nextTotal) * 1000) / 10 : row.ratio90Pct,
        };
      });
    roPerformance = applyOverride(roPerformance);
    moPerformance = applyOverride(moPerformance);
  }

  const roMoTotal =
    roPerformance.reduce((s, o) => s + o.totalCount, 0) +
    moPerformance.reduce((s, o) => s + o.totalCount, 0);
  const totalContracts =
    bmDashboardPortfolio?.totalContracts && bmDashboardPortfolio.totalContracts > 0
      ? bmDashboardPortfolio.totalContracts
      : roMoTotal > 0
        ? roMoTotal
        : allRecords.length;
  const belowOneCount =
    bmDashboardPortfolio?.belowOneCount && bmDashboardPortfolio.belowOneCount > 0
      ? bmDashboardPortfolio.belowOneCount
      : allRecords.filter((r) => (r.currentAge || 0) <= 1.0).length;
  const ratio90Pct =
    totalContracts > 0 ? Math.round((belowOneCount / totalContracts) * 1000) / 10 : 0;
  const openingNplCount = allRecords.filter((r) => (r.opNpl || 0) > 0).length;
  const closingNplCount = allRecords.filter((r) => (r.npl || 0) > 0).length;
  const totalOpNpl = allRecords.reduce((s, r) => s + (r.opNpl || 0), 0);
  const totalClosingNpl = allRecords.reduce((s, r) => s + (r.npl || 0), 0);

  const bmBranchSnapshot = {
    ageBuckets,
    roPerformance,
    moPerformance,
    ageGroupEfforts: computeAgeGroupEfforts(allRecords),
    belowOneQuickWins: extractBelowOneQuickWins(allRecords),
    belowThreeSummary: computeBelowThreeCollectionSnapshot(
      allRecords,
      650,
      bmDashboardBelowThree,
    ),
    totalContracts,
    belowOneCount,
    ratio90Pct,
    openingNplCount,
    closingNplCount,
    totalOpNpl,
    totalClosingNpl,
  };

  const eligibleRecords: AersRecord[] = [];
  const excludedRegularContractNos: string[] = [];
  const compactAllContracts: Record<string, CompactContractSnapshot> = {};

  for (const r of allRecords) {
    const normNo = normalizeContractNo(r.contractNo);
    if (normNo) {
      compactAllContracts[normNo] = buildCompactContractSnapshot(r);
    }
    const mrpHit = mrpMap?.get(normNo);
    if (isEligibleNplOrBorderline(r, mrpHit)) {
      eligibleRecords.push(r);
    } else {
      excludedRegularContractNos.push(normNo);
    }
  }

  if (mrpSupplementalMap && mrpSupplementalMap.size > 0) {
    for (const [normNo, sup] of mrpSupplementalMap.entries()) {
      if (!normNo) continue;
      const prev = compactAllContracts[normNo];
      if (!prev) {
        compactAllContracts[normNo] = {
          c: sup.cusName || '',
          oa: sup.opAge ?? 0,
          ca: sup.currentAge ?? 0,
          od: Math.round(sup.opBalDebtor || 0),
          cd: Math.round(sup.closingDebtor || 0),
          du: Math.round(sup.dueBudgetMonth || 0),
          co: Math.round(sup.totalCollection || 0),
          lp: sup.lastPayDate || '',
          la: Math.round(sup.lastPaidAmount || 0),
          dp: Math.round(sup.actualDpd || 0),
          np: Math.round(sup.npl || 0),
          ...(sup.opNpl ? { on: Math.round(sup.opNpl) } : {}),
          ae: Math.round(sup.assignOfficerEfforts || 0),
          te: Math.round(sup.totalEfforts || 0),
          or: (sup.officeType === 'MO' ? sup.marketingOfficer : sup.recoveryOfficer) || sup.recoveryOfficer || sup.marketingOfficer || '',
          ...(sup.recoveryOfficer ? { ro: sup.recoveryOfficer } : {}),
          ...(sup.marketingOfficer ? { mo: sup.marketingOfficer } : {}),
          ...(sup.officeType ? { ot: sup.officeType } : {}),
        };
      } else {
        if (sup.lastPayDate && (!prev.lp || sup.lastPayDate >= prev.lp)) {
          prev.lp = sup.lastPayDate;
        }
        if (sup.opBalDebtor !== undefined) prev.od = Math.round(sup.opBalDebtor);
        if (sup.closingDebtor !== undefined) prev.cd = Math.round(sup.closingDebtor);
        if (sup.totalCollection !== undefined && sup.totalCollection > 0) {
          prev.co = Math.round(sup.totalCollection);
        }
        if (sup.lastPaidAmount !== undefined && sup.lastPaidAmount > 0) {
          prev.la = Math.round(sup.lastPaidAmount);
        }
      }
    }
  }

  return {
    records: eligibleRecords,
    metadata: {
      ...baseResult.metadata,
      totalContractsCount: eligibleRecords.length,
      excludedRegularCount: excludedRegularContractNos.length,
      bmBranchSnapshot,
    },
    mrpMap,
    compactAllContracts,
    watchlistImports,
    isMultiSheetWorkbook: Boolean(
      mrpMap || watchlistImports || bmDashboardBelowThree || bmDashboardPortfolio,
    ),
    excludedRegularContractNos,
  };
}

function sheetLooksLikeAersData(rows: unknown[][]): boolean {
  for (let r = 0; r < Math.min(15, rows.length); r++) {
    const cells = (rows[r] || []).map((c) =>
      String(c ?? '').trim().toUpperCase().replace(/\s+/g, ' '),
    );
    const hasContract = cells.some(
      (h) =>
        h === 'CONTRACT_NO' ||
        h === 'CONTRACT NO' ||
        h === 'CONTRACT NO. LINK' ||
        h === 'CONTRACT NO LINK' ||
        h === 'CONTRACT_NO_LINK' ||
        h === 'CONTRACT NUMBER',
    );
    const hasMetrics = cells.some(
      (h) =>
        h === 'CLOSING_DEBTOR' ||
        h === 'CLOSING DEBTOR' ||
        h === 'DEBTOR' ||
        h === 'OP DEBTOR' ||
        h === 'ACTUAL_DPD' ||
        h === 'ACTUAL DPD' ||
        h === 'CURRENT DPD' ||
        h === 'CURRENT_AGE' ||
        h === 'CURRENT AGE' ||
        h === 'OP_AGE' ||
        h === 'OP AGE' ||
        h === 'NPL',
    );
    if (hasContract && hasMetrics) return true;
  }
  return false;
}

export function parseAersWorkbook(
  buffer: ArrayBuffer,
  fileName: string,
): ParsedAersResult {
  const workbook = XLSX.read(buffer, { type: 'array', raw: true });
  if (!workbook.SheetNames.length) {
    throw new Error('Uploaded file contains no worksheets.');
  }

  const sheetLookup = new Map<string, string>();
  workbook.SheetNames.forEach((name) => {
    sheetLookup.set(name.trim().toLowerCase(), name);
  });

  const sheetRowsCache = new Map<string, unknown[][]>();
  const getSheetRows = (name: string): unknown[][] => {
    const cached = sheetRowsCache.get(name);
    if (cached) return cached;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], {
      header: 1,
      defval: '',
      blankrows: false,
    });
    sheetRowsCache.set(name, rows);
    return rows;
  };

  const validCandidates: { name: string; rowCount: number; priority: number }[] = [];
  for (const candidate of workbook.SheetNames) {
    if (/bm.*dash|dashboard.*bm|interact/i.test(candidate)) continue;
    const rows = getSheetRows(candidate);
    if (rows.length < 2 || !sheetLooksLikeAersData(rows)) continue;
    const lower = candidate.trim().toLowerCase();
    const priority = lower === 'aers' ? 3 : lower === 'sheet1' ? 2 : lower.includes('mrp') ? 1 : 2;
    validCandidates.push({ name: candidate, rowCount: rows.length, priority });
  }

  let aersSheetName = '';
  if (validCandidates.length > 0) {
    const dedicatedAers = validCandidates.find((c) => c.name.trim().toLowerCase() === 'aers');
    if (dedicatedAers && dedicatedAers.rowCount >= 20) {
      aersSheetName = dedicatedAers.name;
    } else {
      validCandidates.sort((a, b) => {
        if (b.rowCount > a.rowCount * 1.5) return 1;
        if (a.rowCount > b.rowCount * 1.5) return -1;
        return b.priority - a.priority || b.rowCount - a.rowCount;
      });
      aersSheetName = validCandidates[0].name;
    }
  } else {
    aersSheetName =
      sheetLookup.get('aers') ??
      sheetLookup.get('sheet1') ??
      sheetLookup.get('mrp') ??
      workbook.SheetNames.find((n) => !/bm.*dash|dashboard/i.test(n)) ??
      workbook.SheetNames[0];
  }

  const aersRows = getSheetRows(aersSheetName);
  const baseResult = parseAersRows(aersRows, fileName);

  const mrpSheetName =
    sheetLookup.get('mrp') ??
    workbook.SheetNames.find((n) => n.trim().toLowerCase().includes('mrp'));
  let mrpMap: Map<string, MrpEnrichment> | undefined;
  let mrpSupplementalMap: Map<string, MrpSupplementalData> | undefined;
  if (mrpSheetName) {
    const mrpRows = getSheetRows(mrpSheetName);
    const parsedMrp = parseMrpSheet(mrpRows);
    if (parsedMrp.mrpMap.size > 0) {
      mrpMap = parsedMrp.mrpMap;
    }
    if (parsedMrp.supplementalMap.size > 0) {
      mrpSupplementalMap = parsedMrp.supplementalMap;
      baseResult.records = baseResult.records.map((rec) => {
        const sup = parsedMrp.supplementalMap.get(normalizeContractNo(rec.contractNo));
        if (!sup) return rec;
        const resolvedLastPayDate =
          sup.lastPayDate && (!rec.lastPayDate || sup.lastPayDate >= rec.lastPayDate)
            ? sup.lastPayDate
            : rec.lastPayDate || sup.lastPayDate || '';
        return {
          ...rec,
          cusName: sup.cusName || rec.cusName,
          lastPayDate: resolvedLastPayDate,
          lastPaidAmount:
            sup.lastPaidAmount !== undefined && sup.lastPaidAmount > 0
              ? sup.lastPaidAmount
              : rec.lastPaidAmount,
          opBalDebtor: sup.opBalDebtor ?? rec.opBalDebtor,
          closingDebtor: sup.closingDebtor ?? rec.closingDebtor,
          dueBudgetMonth:
            sup.dueBudgetMonth !== undefined && sup.dueBudgetMonth > 0
              ? sup.dueBudgetMonth
              : rec.dueBudgetMonth,
          totalCollection:
            sup.totalCollection !== undefined && sup.totalCollection > 0
              ? sup.totalCollection
              : rec.totalCollection,
          officeType: rec.officeType || sup.officeType || rec.officeType,
          marketingOfficer: rec.marketingOfficer || sup.marketingOfficer || rec.marketingOfficer,
          recoveryOfficer: rec.recoveryOfficer || sup.recoveryOfficer || rec.recoveryOfficer,
        };
      });
    }
  }

  const sheet2Name =
    sheetLookup.get('sheet2') ??
    sheetLookup.get('ro watchlist') ??
    sheetLookup.get('watchlist');
  let watchlistImports: Sheet2WatchlistRow[] | undefined;
  if (sheet2Name && sheet2Name !== aersSheetName) {
    const s2Rows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets[sheet2Name],
      { header: 1, defval: '', blankrows: false },
    );
    const parsedS2 = parseSheet2Watchlist(s2Rows);
    if (parsedS2.length > 0) {
      watchlistImports = parsedS2;
    }
  }

  const bmDashSheetName =
    sheetLookup.get('bm dashboard') ??
    sheetLookup.get('bm_dashboard') ??
    sheetLookup.get('bmdashboard') ??
    workbook.SheetNames.find((n) => /bm.*dash|dashboard.*bm/i.test(n)) ??
    workbook.SheetNames.find(
      (n) =>
        /dashboard|summary/i.test(n) &&
        n !== aersSheetName &&
        n !== mrpSheetName &&
        n !== sheet2Name,
    );

  let bmDashboardBelowThree: BmDashboardBelowThreeExtracted | undefined;
  let bmDashboardPortfolio: BmDashboardPortfolioExtracted | undefined;
  if (bmDashSheetName && bmDashSheetName !== aersSheetName) {
    const knownOfficers = new Map<string, { officer: string; role: 'RO' | 'MO' }>();
    for (const rec of baseResult.records) {
      const roleNorm = getNormalizedOfficerRole(rec.officeType);
      if (roleNorm === 'OTHER') continue;
      const off = getOfficerByOfficeType(rec);
      if (!off || off.startsWith('Unassigned')) continue;
      knownOfficers.set(`${roleNorm}::${off.toLowerCase()}`, {
        officer: off,
        role: roleNorm,
      });
      if (!knownOfficers.has(off.toLowerCase())) {
        knownOfficers.set(off.toLowerCase(), { officer: off, role: roleNorm });
      }
    }
    const bmRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets[bmDashSheetName],
      { header: 1, defval: '', blankrows: false },
    );
    bmDashboardBelowThree = parseBmDashboardBelowThree(
      bmRows,
      bmDashSheetName,
      knownOfficers,
    );
    bmDashboardPortfolio = parseBmDashboardPortfolio(bmRows, knownOfficers);
  }

  return applyStrictNplUniverseFilter(
    baseResult,
    mrpMap,
    watchlistImports,
    bmDashboardBelowThree,
    bmDashboardPortfolio,
    mrpSupplementalMap,
  );
}

export function parseAersPastedText(
  rawText: string,
  sourceName = 'Daily Pasted AERS Evaluation',
): ParsedAersResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste Age Evaluation rows from Excel or CSV first.');
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const usesTabs = lines.some((l) => l.includes('\t'));

  if (usesTabs) {
    const rows = lines.map((line) => line.split('\t').map((c) => c.trim()));
    return applyStrictNplUniverseFilter(parseAersRows(rows, sourceName));
  }

  const workbook = XLSX.read(trimmed, { type: 'string', raw: true });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });
  return applyStrictNplUniverseFilter(parseAersRows(rows, sourceName));
}

export interface SyncResult {
  updatedContracts: TrackedContract[];
  syncedCount: number;
  importedFromSheet2Count: number;
  skippedRegularSheet2Count: number;
  mrpEnrichedCount: number;
  newlySavedCount: number;
  newlySavedAmount: number;
  brokenPpCount: number;
  snapshot: MonthlySnapshot;
}

export function syncTrackedContractsWithAers(
  tracked: TrackedContract[],
  aersMap: Map<string, AersRecord>,
  aersMeta: AersMetadata,
  options?: {
    mrpMap?: Map<string, MrpEnrichment>;
    watchlistImports?: Sheet2WatchlistRow[];
  },
): SyncResult {
  const todayISO = getTodayISO();
  const mrpMap = options?.mrpMap;
  const watchlistImports = options?.watchlistImports ?? [];

  const existingKeys = new Set(
    tracked.map((c) => normalizeContractNo(c.contractNo)),
  );
  let importedFromSheet2Count = 0;
  let skippedRegularSheet2Count = 0;

  const seededFromSheet2: TrackedContract[] = [];
  for (const row of watchlistImports) {
    const key = normalizeContractNo(row.contractNo);
    if (!key || existingKeys.has(key)) continue;

    const match = aersMap.get(key);
    const mrpHit = mrpMap?.get(key);
    if (!match && !mrpHit?.borderNpl) {
      skippedRegularSheet2Count += 1;
      continue;
    }

    existingKeys.add(key);
    importedFromSheet2Count += 1;

    const assignedOfficer = match
      ? getOfficerByOfficeType(match)
      : stripOfficerPrefix(row.ro);

    seededFromSheet2.push({
      contractNo: key,
      cusName: match?.cusName || row.name || 'Unnamed Client',
      mobileNo: match?.mobileNo || '',
      address: match?.address || '',
      officeType: match?.officeType,
      opAge: match?.opAge ?? 0,
      currentAge: match?.currentAge ?? 0,
      opBalDebtor: match?.opBalDebtor,
      closingDebtor: match?.closingDebtor ?? 0,
      capitalOutstanding: match?.capitalOutstanding ?? 0,
      opCapitalOutstanding: match?.opCapitalOutstanding ?? 0,
      capitalArrears: match?.capitalArrears ?? 0,
      currentMonthDue: match?.currentMonthDue,
      totalCollection: match?.totalCollection,
      opNpl: match?.opNpl ?? 0,
      npl: match?.npl ?? 0,
      actualDpd: match?.actualDpd ?? 0,
      monthEndForecastDpd: match?.monthEndForecastDpd ?? 0,
      minAmountToReverseNpl: match?.minAmountToReverseNpl ?? 0,
      recoveryOfficer: stripOfficerPrefix(match?.recoveryOfficer || row.ro),
      marketingOfficer: stripOfficerPrefix(match?.marketingOfficer),
      lastPayDate: match?.lastPayDate || '',
      lastPaidAmount: match?.lastPaidAmount ?? 0,
      nplReason: match?.nplReason,
      worstCaseProduct: match?.worstCaseProduct,
      assignOfficerEfforts: match?.assignOfficerEfforts,
      totalEfforts: match?.totalEfforts,
      vehicleNo: match?.currentStock
        ? normalizeVehicleNo(match.currentStock)
        : '',
      visitWith: 'My Self',
      visitDate: todayISO,
      ppDate: '',
      handOverDate: '',
      remark: 'Imported from Sheet2 Watchlist.',
      remarkBy: assignedOfficer || 'Officer',
      ro: assignedOfficer,
      currentSituation: 'Active Follow-Up',
      mrp: mrpHit,
      locationUrl: '',
      nplSavedAmount: 0,
      addedAt: todayISO,
      lastSyncedAt: aersMeta.printedDateTime,
      visitHistory: [],
    });
  }

  const combinedTracked =
    seededFromSheet2.length > 0 ? [...seededFromSheet2, ...tracked] : tracked;

  let syncedCount = 0;
  let mrpEnrichedCount = 0;
  let newlySavedCount = 0;
  let newlySavedAmount = 0;
  let brokenPpCount = 0;
  let fallenNplCount = 0;
  let newNplAmount = 0;
  let totalCollection = 0;
  let totalDueBudget = 0;

  const updatedContracts = combinedTracked.map((item) => {
    const key = normalizeContractNo(item.contractNo);
    const match = aersMap.get(key);
    const mrpHit = mrpMap?.get(key);
    const nextMrp = mrpHit ?? item.mrp;
    if (mrpHit) mrpEnrichedCount += 1;

    if (!match) {
      if (isBrokenPromiseToPay(item, todayISO)) {
        brokenPpCount += 1;
        return {
          ...item,
          mrp: nextMrp,
          currentSituation: 'BROKEN P/P' as ContractSituation,
        };
      }
      return nextMrp !== item.mrp ? { ...item, mrp: nextMrp } : item;
    }

    syncedCount += 1;
    totalCollection += match.totalCollection;
    totalDueBudget += match.dueBudgetMonth || match.currentMonthDue;

    const startedAtRiskOn1st =
      item.opNpl > 0 ||
      match.opNpl > 0 ||
      item.npl > 0 ||
      item.opAge >= 2.01 ||
      match.opAge >= 2.01 ||
      item.monthEndForecastDpd >= 91;
    const hasPaymentOrSafeForecast =
      match.opNpl > 0 ||
      item.opNpl > 0 ||
      item.npl > 0 ||
      match.totalCollection > 0 ||
      match.lastPaidAmount > 0 ||
      (match.monthEndForecastDpd > 0 && match.monthEndForecastDpd < 80);
    const nowCleanOn30th =
      match.npl === 0 &&
      match.actualDpd < 91 &&
      match.monthEndForecastDpd < 91 &&
      hasPaymentOrSafeForecast;

    let nextSituation: ContractSituation = item.currentSituation;
    let nextNplSavedAmount = item.nplSavedAmount || 0;

    const capWithArrears =
      (match.capitalOutstanding ||
        item.capitalOutstanding ||
        match.opCapitalOutstanding ||
        item.opCapitalOutstanding ||
        0) + (match.capitalArrears || item.capitalArrears || 0);

    const opCapWithArrears =
      (match.opCapitalOutstanding ||
        item.opCapitalOutstanding ||
        match.capitalOutstanding ||
        item.capitalOutstanding ||
        0) + (match.capitalArrears || item.capitalArrears || 0);

    if (startedAtRiskOn1st && nowCleanOn30th) {
      nextSituation = 'NPL SAVED';
      const savedValue =
        match.opNpl > 0
          ? match.opNpl
          : item.opNpl > 0
            ? item.opNpl
            : item.npl > 0
              ? item.npl
              : opCapWithArrears > 0
                ? opCapWithArrears
                : match.closingDebtor || item.closingDebtor;
      nextNplSavedAmount = savedValue;
      if (item.currentSituation !== 'NPL SAVED') {
        newlySavedCount += 1;
        newlySavedAmount += savedValue;
      }
    } else {
      const transitionedToNpl =
        item.npl === 0 &&
        item.actualDpd < 91 &&
        (match.npl > 0 || match.actualDpd >= 91);
      const monthToDateFallen = isFallenNplAccount(match);
      if (transitionedToNpl || monthToDateFallen) {
        fallenNplCount += 1;
        newNplAmount += match.npl > 0 ? match.npl : capWithArrears;
      }
      const candidate: TrackedContract = {
        ...item,
        lastPayDate: match.lastPayDate,
      };
      if (isBrokenPromiseToPay(candidate, todayISO)) {
        nextSituation = 'BROKEN P/P';
        brokenPpCount += 1;
      } else if (item.currentSituation === 'NPL SAVED') {
        nextSituation = 'Active Follow-Up';
        nextNplSavedAmount = 0;
      }
    }

    const nextOfficeType = match.officeType || item.officeType;
    const nextRo = stripOfficerPrefix(match.recoveryOfficer || item.recoveryOfficer);
    const nextMo = stripOfficerPrefix(match.marketingOfficer || item.marketingOfficer);
    const dynamicOfficer = getOfficerByOfficeType({
      officeType: nextOfficeType,
      marketingOfficer: nextMo,
      recoveryOfficer: nextRo,
    });

    return {
      ...item,
      cusName: match.cusName || item.cusName,
      mobileNo: match.mobileNo || item.mobileNo,
      address: match.address || item.address,
      opAge: match.opAge,
      currentAge: match.currentAge,
      opBalDebtor: match.opBalDebtor,
      closingDebtor: match.closingDebtor,
      capitalOutstanding: match.capitalOutstanding,
      opCapitalOutstanding: match.opCapitalOutstanding,
      capitalArrears: match.capitalArrears ?? item.capitalArrears,
      currentMonthDue: match.currentMonthDue,
      totalCollection: match.totalCollection,
      opNpl: match.opNpl,
      npl: match.npl,
      actualDpd: match.actualDpd,
      monthEndForecastDpd: match.monthEndForecastDpd,
      minAmountToReverseNpl: match.minAmountToReverseNpl,
      recoveryOfficer: nextRo,
      marketingOfficer: nextMo,
      ro: dynamicOfficer !== 'Unassigned' ? dynamicOfficer : stripOfficerPrefix(item.ro),
      lastPayDate: match.lastPayDate,
      lastPaidAmount: match.lastPaidAmount,
      nplReason: match.nplReason,
      worstCaseProduct: match.worstCaseProduct,
      officeType: nextOfficeType,
      assignOfficerEfforts: match.assignOfficerEfforts,
      totalEfforts: match.totalEfforts,
