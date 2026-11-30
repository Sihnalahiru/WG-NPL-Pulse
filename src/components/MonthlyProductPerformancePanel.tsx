import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  Download,
  Search,
  TrendingUp,
  Upload,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import type {
  AersMetadata,
  AersRecord,
  CompactContractSnapshot,
  HistoricalMonthDataset,
  HistoricalOfficerMonthMetrics,
  MonthlySnapshot,
  OfficerDepartment,
} from '../types/recovery';
import {
  computeBranchMonthTotals,
  exportHistoricalPerformanceWorkbook,
  mergeCompletePerformanceTimeline,
  parseHistoricalPerformanceWorkbook,
} from '../utils/historicalPerformanceEngine';
import { formatCompactRs, formatCurrencyRs } from '../utils/recoveryEngine';
import { getOfficerProfile } from '../data/historicalBranchPerformance';
import { UserAvatar } from './UserAvatar';

interface MonthlyProductPerformancePanelProps {
  aersRecords: AersRecord[];
  aersMeta: AersMetadata | null;
  compactLookup?: Record<string, CompactContractSnapshot>;
  monthlySnapshots: MonthlySnapshot[];
  uploadedHistoricalMonths?: HistoricalMonthDataset[];
  isDark: boolean;
  isAdmin: boolean;
  onImportHistoricalMonths?: (months: HistoricalMonthDataset[], fileName: string) => void;
  onNotify?: (title: string, detail: string, type: 'success' | 'info' | 'error') => void;
}

type MetricCategory =
  | 'overview'
  | 'ratio90'
  | 'debtor'
  | 'npl'
  | 'below3'
  | 'disbursement'
  | 'above2_fullpaid';

type DeptFilter = 'ALL' | 'Recoveries' | 'Credit' | 'Micro Finance';

function formatMillions(val?: number): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  if (val === 0) return 'Rs. 0';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `${sign}Rs. ${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}Rs. ${(abs / 1_000).toFixed(1)}K`;
  return `${sign}Rs. ${abs.toFixed(0)}`;
}

function formatSignedRs(val?: number): string {
  if (val === undefined || !Number.isFinite(val)) return '—';
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${formatCompactRs(val)}`;
}

export function MonthlyProductPerformancePanel({
  aersRecords,
  aersMeta,
  compactLookup,
  monthlySnapshots,
  uploadedHistoricalMonths,
  isDark,
  isAdmin,
  onImportHistoricalMonths,
  onNotify,
}: MonthlyProductPerformancePanelProps) {
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('ALL');
  const [metricCategory, setMetricCategory] = useState<MetricCategory>('overview');
  const [deptFilter, setDeptFilter] = useState<DeptFilter>('ALL');
  const [includeResigned, setIncludeResigned] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedOfficer, setSelectedOfficer] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const timeline = useMemo(
    () =>
      mergeCompletePerformanceTimeline({
        uploadedHistoricalMonths,
        monthlySnapshots,
        aersRecords,
        aersMeta,
        compactLookup,
      }),
    [uploadedHistoricalMonths, monthlySnapshots, aersRecords, aersMeta, compactLookup],
  );

  const branchSeries = useMemo(
    () =>
      timeline.map((m) => computeBranchMonthTotals(m, deptFilter, includeResigned)),
    [timeline, deptFilter, includeResigned],
  );

  const activeMonthObj = useMemo(() => {
    if (selectedMonthKey === 'ALL') return null;
    return timeline.find((m) => m.monthKey === selectedMonthKey) ?? null;
  }, [timeline, selectedMonthKey]);

  const latestTotals = branchSeries[branchSeries.length - 1];
  const prevTotals =
    branchSeries.length >= 2 ? branchSeries[branchSeries.length - 2] : undefined;
  const focusTotals =
    selectedMonthKey === 'ALL'
      ? latestTotals
      : branchSeries.find((b) => b.monthKey === selectedMonthKey) ?? latestTotals;
  const focusIndex = branchSeries.findIndex((b) => b.monthKey === focusTotals?.monthKey);
  const compareTotals = focusIndex > 0 ? branchSeries[focusIndex - 1] : prevTotals;

  // Build unique officer list across entire Apr -> Present timeline
  const allOfficersInTimeline = useMemo(() => {
    const map = new Map<
      string,
      {
        officer: string;
        department: OfficerDepartment;
        role: 'RO' | 'MO';
        employmentStatus: 'active' | 'resigned';
        activeThroughMonth?: string;
        note?: string;
        activeMonthsCount: number;
      }
    >();

    for (const m of timeline) {
      for (const o of m.officers) {
        if (!o.activeInMonth) continue;
        const key = o.officer.toLowerCase();
        const profile = getOfficerProfile(o.officer);
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            officer: o.officer,
            department: o.department || profile.department,
            role: o.role || profile.defaultRole,
            employmentStatus: profile.employmentStatus,
            activeThroughMonth: profile.activeThroughMonth,
            note: profile.note,
            activeMonthsCount: 1,
          });
        } else {
          existing.activeMonthsCount += 1;
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values())
      .filter((o) => {
        if (!includeResigned && o.employmentStatus === 'resigned') return false;
        if (deptFilter !== 'ALL' && o.department !== deptFilter) return false;
        if (q && !o.officer.toLowerCase().includes(q) && !o.department.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.employmentStatus !== b.employmentStatus) {
          return a.employmentStatus === 'active' ? -1 : 1;
        }
        return a.officer.localeCompare(b.officer);
      });
  }, [timeline, includeResigned, deptFilter, searchQuery]);

  // Single-month officer rows
  const singleMonthOfficerRows = useMemo(() => {
    if (!activeMonthObj) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeMonthObj.officers
      .filter((o) => {
        if (!o.activeInMonth) return false;
        if (!includeResigned && o.employmentStatus === 'resigned') return false;
        if (deptFilter !== 'ALL' && o.department !== deptFilter) return false;
        if (q && !o.officer.toLowerCase().includes(q) && !o.department.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.closingNpl || 0) - (a.closingNpl || 0) || a.officer.localeCompare(b.officer));
  }, [activeMonthObj, includeResigned, deptFilter, searchQuery]);

  // Officer deep-dive series when clicking any officer
  const officerTrajectory = useMemo(() => {
    if (!selectedOfficer) return null;
    const lower = selectedOfficer.toLowerCase();
    const profile = getOfficerProfile(selectedOfficer);
    const rows = timeline.map((m) => {
      const hit = m.officers.find(
        (o) => o.officer.toLowerCase() === lower && o.activeInMonth,
      );
      return {
        monthKey: m.monthKey,
        label: m.label,
        isLiveMonth: Boolean(m.isLiveMonth),
        active: Boolean(hit),
        metrics: hit ?? null,
      };
    });
    return {
      officer: profile.officer !== 'Unknown' ? profile.officer : selectedOfficer,
      profile,
      rows,
    };
  }, [selectedOfficer, timeline]);

  // Chart data formatted cleanly
  const chartData = useMemo(
    () =>
      branchSeries.map((b) => ({
        name: b.label.replace(' 2026', ''),
        monthKey: b.monthKey,
        ratio90Pct: b.ratio90Pct,
        below3Pct: b.below3RatioPct,
        fullPaidPct: b.fullPaidRatioPct,
        opNplM: Math.round((b.openingNpl / 1_000_000) * 100) / 100,
        clNplM: Math.round((b.closingNpl / 1_000_000) * 100) / 100,
        opDebtorM: Math.round((b.openingDebtor / 1_000_000) * 100) / 100,
        clDebtorM: Math.round((b.closingDebtor / 1_000_000) * 100) / 100,
        finAmtM: Math.round((b.disbursementFinanceAmount / 1_000_000) * 100) / 100,
        mb: b.disbursementMb,
        fb: b.disbursementFb,
        tw: b.disbursementTw,
        other: b.disbursementOther,
        above2: b.above2Count,
      })),
    [branchSeries],
  );

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#27272a' : '#e4e4e7';
  const tooltipBg = isDark ? '#18181b' : '#ffffff';
  const tooltipBorder = isDark ? '#3f3f46' : '#e4e4e7';

  const handleUploadPastExcel = async (file: File) => {
    if (!isAdmin) return;
    setIsImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const { months, importedCount } = parseHistoricalPerformanceWorkbook(
        buf,
        file.name,
      );
      if (months.length === 0 || importedCount === 0) {
        onNotify?.(
          'No Monthly Rows Detected',
          `Could not locate recognizable monthly performance tables inside "${file.name}".`,
          'error',
        );
        return;
      }
      onImportHistoricalMonths?.(months, file.name);
      onNotify?.(
        'Historical Months Imported',
        `Merged ${months.length} month(s) (${importedCount} officer-month records) from ${file.name}.`,
        'success',
      );
    } catch (err) {
      onNotify?.(
        'Excel Import Failed',
        err instanceof Error ? err.message : 'Unable to read Excel file.',
        'error',
      );
    } finally {
      setIsImporting(false);
    }
  };

  const renderTrendCell = (
    m: HistoricalMonthDataset,
    officerName: string,
  ) => {
    const o = m.officers.find(
      (x) => x.officer.toLowerCase() === officerName.toLowerCase() && x.activeInMonth,
    );
    if (!o) {
      const prof = getOfficerProfile(officerName);
      const resignedBefore =
        prof.employmentStatus === 'resigned' &&
        prof.activeThroughMonth &&
        m.monthKey > prof.activeThroughMonth;
      return (
        <span className="text-[11px] text-zinc-400 dark:text-zinc-600">
          {resignedBefore ? 'Resigned' : '—'}
        </span>
      );
    }

    switch (metricCategory) {
      case 'ratio90':
      case 'overview':
        if (o.ratio90Pct === undefined) {
          return <span className="text-zinc-400">—</span>;
        }
        return (
          <div className="leading-tight">
            <div
              className={`font-mono font-bold ${
                o.ratio90Pct >= 90
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : o.ratio90Pct >= 80
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {o.ratio90Pct.toFixed(1)}%
            </div>
            <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              {o.belowOneCount}/{o.totalContracts}
            </div>
          </div>
        );

      case 'debtor':
        if (o.closingDebtor === undefined) return <span className="text-zinc-400">—</span>;
        return (
          <div className="leading-tight">
            <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {formatMillions(o.closingDebtor)}
            </div>
            {o.debtorVariance !== undefined && (
              <div
                className={`text-[10px] font-mono ${
                  o.debtorVariance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatSignedRs(o.debtorVariance)}
              </div>
            )}
          </div>
        );

      case 'npl':
        if (o.closingNpl === undefined) return <span className="text-zinc-400">—</span>;
        return (
          <div className="leading-tight">
            <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {formatMillions(o.closingNpl)}
            </div>
            {o.nplVariance !== undefined && (
              <div
                className={`text-[10px] font-mono ${
                  o.nplVariance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatSignedRs(o.nplVariance)}
              </div>
            )}
          </div>
        );

      case 'below3':
        if (o.below3DueBudget === undefined && o.below3Collection === undefined) {
          return <span className="text-zinc-400">—</span>;
        }
        return (
          <div className="leading-tight">
            <div
              className={`font-mono font-bold ${
                (o.below3RatioPct || 0) >= 90
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : (o.below3RatioPct || 0) >= 80
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {(o.below3RatioPct ?? 0).toFixed(1)}%
            </div>
            <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              {formatCompactRs(o.below3Collection || 0)}
            </div>
          </div>
        );

      case 'disbursement':
        if (o.disbursementCases === undefined) {
          return <span className="text-zinc-400">—</span>;
        }
        return (
          <div className="leading-tight">
            <div className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
              {o.disbursementCases} cases
            </div>
            <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
              {formatMillions(o.disbursementFinanceAmount)}
            </div>
          </div>
        );

      case 'above2_fullpaid':
        if (o.above2Count === undefined && o.fullPaidRatioPct === undefined) {
          return <span className="text-zinc-400">—</span>;
        }
        return (
          <div className="leading-tight">
            <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {o.above2Count !== undefined ? `A2: ${o.above2Count}` : '—'}
            </div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
              {o.fullPaidRatioPct !== undefined ? `FP: ${o.fullPaidRatioPct.toFixed(0)}%` : ''}
            </div>
          </div>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls Surface */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="text-xs font-semibold text-red-700 dark:text-red-400 flex items-center gap-2">
              <CalendarRange className="w-4 h-4 shrink-0" />
              <span>WG Branch Historical &amp; Live Product Performance · April 2026 to Present</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 text-balance">
              Product, Collection &amp; Officer Evolution Since April
            </h1>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Historical April–October 2026 metrics are preloaded alongside automatic live tracking for{' '}
              <strong>November 2026 &amp; future months</strong> from every uploaded AERS/MRP workbook. Resigned officers remain visible in the exact months they managed portfolios without skewing current active totals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && (
              <label
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 ${
                  isImporting ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                {isImporting ? 'Importing...' : 'Import Past Excel'}
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadPastExcel(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => exportHistoricalPerformanceWorkbook(timeline)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-red-700 text-white hover:bg-red-600 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Apr–Present (.xlsx)
            </button>
          </div>
        </div>

        {/* Month Timeline Segmented Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl">
          <button
            type="button"
            onClick={() => setSelectedMonthKey('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedMonthKey === 'ALL'
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            All Months (Apr → Present)
          </button>
          {timeline.map((m) => {
            const active = selectedMonthKey === m.monthKey;
            return (
              <button
                key={m.monthKey}
                type="button"
                onClick={() => setSelectedMonthKey(m.monthKey)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? m.isLiveMonth
                      ? 'bg-red-700 text-white shadow-xs'
                      : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                    : m.isLiveMonth
                      ? 'text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Metric Category Tabs + Department & Resigned Filters */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl">
            {(
              [
                { id: 'overview', label: 'Executive Overview' },
                { id: 'ratio90', label: '90 Ratio' },
                { id: 'debtor', label: 'Debtor Movement' },
                { id: 'npl', label: 'NPL Exposure' },
                { id: 'below3', label: 'Below 3 Coll.' },
                { id: 'disbursement', label: 'Disbursement (MB/FB/TW)' },
                { id: 'above2_fullpaid', label: 'Above 2 & Full Paid' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMetricCategory(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  metricCategory === tab.id
                    ? 'bg-red-700 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg">
              {(['ALL', 'Recoveries', 'Credit', 'Micro Finance'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDeptFilter(d)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    deptFilter === d
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {d === 'ALL' ? 'All Depts' : d}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIncludeResigned((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                includeResigned
                  ? 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 text-zinc-500'
              }`}
            >
              {includeResigned ? (
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <UserMinus className="w-3.5 h-3.5 text-zinc-400" />
              )}
              {includeResigned ? 'Showing Resigned in Active Months' : 'Active Officers Only'}
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip (Tabular Numerals) */}
      {focusTotals && (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
          {/* Card 1: 90 Ratio */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>90 Ratio · {focusTotals.label}</span>
              <span className="font-mono">
                {focusTotals.belowOneCount.toLocaleString()} / {focusTotals.totalContracts.toLocaleString()}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div
                className={`text-2xl font-mono font-bold ${
                  focusTotals.ratio90Pct >= 90
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : focusTotals.ratio90Pct >= 80
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {focusTotals.ratio90Pct.toFixed(1)}%
              </div>
              {compareTotals && compareTotals.totalContracts > 0 && (
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 flex items-center gap-0.5">
                  {focusTotals.ratio90Pct >= compareTotals.ratio90Pct ? (
                    <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  )}
                  {(focusTotals.ratio90Pct - compareTotals.ratio90Pct >= 0 ? '+' : '')}
                  {(focusTotals.ratio90Pct - compareTotals.ratio90Pct).toFixed(1)} pp vs {compareTotals.label.replace(' 2026', '')}
                </div>
              )}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Target 90.0% · {focusTotals.activeOfficerCount} active officers
              {focusTotals.resignedInMonthCount > 0 && ` (${focusTotals.resignedInMonthCount} resigned later)`}
            </div>
          </div>

          {/* Card 2: Closing NPL */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Closing NPL · {focusTotals.label}</span>
              <span className="font-mono">Op: {formatMillions(focusTotals.openingNpl)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl font-mono font-bold text-zinc-900 dark:text-zinc-100">
                {formatMillions(focusTotals.closingNpl)}
              </div>
              <div
                className={`text-[11px] font-mono font-semibold ${
                  focusTotals.nplVariance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                Var {formatSignedRs(focusTotals.nplVariance)}
              </div>
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Positive variance = NPL reduced from Opening
            </div>
          </div>

          {/* Card 3: Closing Debtor */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Closing Debtor · {focusTotals.label}</span>
              <span className="font-mono">
                {focusTotals.openingDebtor > 0
                  ? `Op: ${formatMillions(focusTotals.openingDebtor)}`
                  : 'Active Ledger'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-2xl font-mono font-bold text-zinc-900 dark:text-zinc-100">
                {focusTotals.closingDebtor > 0 ? formatMillions(focusTotals.closingDebtor) : '—'}
              </div>
              {focusTotals.openingDebtor > 0 && (
                <div
                  className={`text-[11px] font-mono font-semibold ${
                    focusTotals.debtorVariance >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  Var {formatSignedRs(focusTotals.debtorVariance)}
                </div>
              )}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {focusTotals.above2Count > 0
                ? `Above 2 contracts: ${focusTotals.above2Count.toLocaleString()}`
                : 'Portfolio debtor exposure movement'}
            </div>
          </div>

          {/* Card 4: Below 3 Collection / Marketing Disbursement */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                {metricCategory === 'disbursement' && focusTotals.disbursementCases > 0
                  ? `Disbursement · ${focusTotals.label}`
                  : `Below 3 Coll. · ${focusTotals.label}`}
              </span>
              <span className="font-mono">
                {metricCategory === 'disbursement' && focusTotals.disbursementCases > 0
                  ? `${focusTotals.disbursementCases} cases`
                  : focusTotals.fullPaidRatioPct > 0
                    ? `FP: ${focusTotals.fullPaidRatioPct.toFixed(1)}%`
                    : ''}
              </span>
            </div>
            {metricCategory === 'disbursement' && focusTotals.disbursementCases > 0 ? (
              <>
                <div className="text-2xl font-mono font-bold text-zinc-900 dark:text-zinc-100">
                  {formatMillions(focusTotals.disbursementFinanceAmount)}
                </div>
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  MB {focusTotals.disbursementMb} · FB {focusTotals.disbursementFb} · TW{' '}
                  {focusTotals.disbursementTw} · Other {focusTotals.disbursementOther}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div
                    className={`text-2xl font-mono font-bold ${
                      focusTotals.below3RatioPct >= 90
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : focusTotals.below3RatioPct >= 80
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {focusTotals.below3DueBudget > 0
                      ? `${focusTotals.below3RatioPct.toFixed(1)}%`
                      : '—'}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    {formatMillions(focusTotals.below3Collection)} / {formatMillions(focusTotals.below3DueBudget)}
                  </div>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Variance: {formatSignedRs(focusTotals.below3Variance)}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Dual Executive Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: 90 Ratio & Below 3 Collection Efficiency Trajectory */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                90 Ratio &amp; Below-3 Collection Trend (Apr → Present)
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Monthly collection efficiency &amp; Below-1 retention against 90% branch target
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                <YAxis stroke={axisColor} fontSize={11} domain={[0, 120]} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={90} stroke="#16a34a" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="ratio90Pct"
                  name="90 Ratio %"
                  stroke="#dc2626"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="below3Pct"
                  name="Below 3 Coll. %"
                  stroke="#16a34a"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="fullPaidPct"
                  name="Full Paid %"
                  stroke="#2563eb"
                  strokeWidth={2}
                  strokeDasharray="4 2"
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Dynamic Context Chart (NPL / Debtor / Disbursement Mix / Above 2) */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {metricCategory === 'disbursement'
                ? 'Product Disbursement Mix (MB / FB / TW / Other)'
                : metricCategory === 'debtor'
                  ? 'Opening vs Closing Debtor Movement (Rs. Millions)'
                  : metricCategory === 'above2_fullpaid'
                    ? 'Above 2 Contracts Count Trajectory'
                    : 'Opening vs Closing NPL Exposure (Rs. Millions)'}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {metricCategory === 'disbursement'
                ? 'Monthly new leasing & microfinance product volumes across Credit & MF officers'
                : metricCategory === 'debtor'
                  ? 'Branch total opening debtor vs closing debtor evolution'
                  : metricCategory === 'above2_fullpaid'
                    ? 'Month-end contracts at Age ≥ 2.00 across active months'
                    : 'Branch opening NPL vs month-end closing NPL (Rs. M)'}
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {metricCategory === 'disbursement' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="fb" name="FB" stackId="prod" fill="#dc2626" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="tw" name="TW" stackId="prod" fill="#d97706" />
                  <Bar dataKey="mb" name="MB" stackId="prod" fill="#2563eb" />
                  <Bar dataKey="other" name="Other" stackId="prod" fill="#64748b" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : metricCategory === 'debtor' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} unit="M" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="opDebtorM" name="Opening Debtor (M)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="clDebtorM" name="Closing Debtor (M)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : metricCategory === 'above2_fullpaid' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="above2" name="Closing 2 & Above" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} unit="M" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="opNplM" name="Opening NPL (M)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="clNplM" name="Closing NPL (M)" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Selected Officer Career Trajectory Card (appears when an officer row is clicked) */}
      {officerTrajectory && (
        <section className="bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-900/60 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <UserAvatar name={officerTrajectory.officer} sizeClass="w-10 h-10 text-xs" />
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  <span>{officerTrajectory.officer}</span>
                  <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                    · {officerTrajectory.profile.department} ({officerTrajectory.profile.defaultRole})
                    {officerTrajectory.profile.employmentStatus === 'resigned' &&
                      ` · Resigned after ${officerTrajectory.profile.activeThroughMonth}`}
                  </span>
                </div>
                {officerTrajectory.profile.note && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {officerTrajectory.profile.note}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedOfficer(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <X className="w-3.5 h-3.5" />
              Close Detail
            </button>
          </div>

          <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-3">Month</th>
                  <th className="py-2.5 px-3 text-right">90 Ratio</th>
                  <th className="py-2.5 px-3 text-right">Closing Debtor (Var)</th>
                  <th className="py-2.5 px-3 text-right">Closing NPL (Var)</th>
                  <th className="py-2.5 px-3 text-right">Below 3 Coll.</th>
                  <th className="py-2.5 px-3 text-right">Above 2</th>
                  <th className="py-2.5 px-3 text-right">Full Paid</th>
                  <th className="py-2.5 px-3 text-right">Disbursement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 tabular-nums">
                {officerTrajectory.rows.map((row) => {
                  const m = row.metrics;
                  return (
                    <tr
                      key={row.monthKey}
                      className={
                        !row.active
                          ? 'bg-zinc-50/50 dark:bg-zinc-950/30 text-zinc-400'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/30'
                      }
                    >
                      <td className="py-2 px-3 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        {row.label}
                      </td>
                      {!m ? (
                        <td colSpan={7} className="py-2 px-3 text-xs text-zinc-400 italic">
                          {officerTrajectory.profile.employmentStatus === 'resigned' &&
                          officerTrajectory.profile.activeThroughMonth &&
                          row.monthKey > officerTrajectory.profile.activeThroughMonth
                            ? 'Inactive — Resigned prior to this month'
                            : 'No portfolio assigned in this month'}
                        </td>
                      ) : (
                        <>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.ratio90Pct !== undefined ? (
                              <span
                                className={
                                  m.ratio90Pct >= 90
                                    ? 'font-bold text-emerald-600 dark:text-emerald-400'
                                    : 'font-semibold text-zinc-900 dark:text-zinc-100'
                                }
                              >
                                {m.ratio90Pct.toFixed(1)}% ({m.belowOneCount}/{m.totalContracts})
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.closingDebtor !== undefined ? (
                              <>
                                <span>{formatMillions(m.closingDebtor)}</span>
                                {m.debtorVariance !== undefined && (
                                  <span
                                    className={`ml-1.5 text-[10px] ${
                                      m.debtorVariance >= 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    ({formatSignedRs(m.debtorVariance)})
                                  </span>
                                )}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.closingNpl !== undefined ? (
                              <>
                                <span>{formatMillions(m.closingNpl)}</span>
                                {m.nplVariance !== undefined && (
                                  <span
                                    className={`ml-1.5 text-[10px] ${
                                      m.nplVariance >= 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    ({formatSignedRs(m.nplVariance)})
                                  </span>
                                )}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.below3RatioPct !== undefined
                              ? `${m.below3RatioPct.toFixed(1)}% (${formatMillions(m.below3Collection)})`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.above2Count !== undefined ? m.above2Count : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.fullPaidRatioPct !== undefined
                              ? `${m.fullPaidRatioPct.toFixed(1)}% (${m.fullPaidCount}/${m.fullPaidTotalContracts})`
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {m.disbursementCases !== undefined
                              ? `${m.disbursementCases} (${formatMillions(m.disbursementFinanceAmount)})`
                              : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Officer Table: Either Multi-Month Matrix (All Months) or Full Scorecard (Single Month) */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {activeMonthObj
                ? `${activeMonthObj.label} — Complete Officer Scorecard (${singleMonthOfficerRows.length})`
                : `Officer Evolution Matrix — Apr 2026 to Present (${allOfficersInTimeline.length} officers)`}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Click any officer row to inspect their complete April → Present career performance history.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter officer or department..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>
        </div>

        {activeMonthObj ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4">Officer</th>
                  <th className="py-2.5 px-3">Dept / Role</th>
                  <th className="py-2.5 px-3 text-right">90 Ratio</th>
                  <th className="py-2.5 px-3 text-right">Closing Debtor</th>
                  <th className="py-2.5 px-3 text-right">Debtor Var</th>
                  <th className="py-2.5 px-3 text-right">Closing NPL</th>
                  <th className="py-2.5 px-3 text-right">NPL Var</th>
                  <th className="py-2.5 px-3 text-right">Below 3 Coll.</th>
                  <th className="py-2.5 px-3 text-right">Above 2 / FP</th>
                  <th className="py-2.5 px-4 text-right">Disbursement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 tabular-nums">
                {singleMonthOfficerRows.map((o: HistoricalOfficerMonthMetrics) => (
                  <tr
                    key={`${o.role}_${o.officer}`}
                    onClick={() => setSelectedOfficer(o.officer)}
                    className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={o.officer} sizeClass="w-7 h-7 text-[10px]" />
                        <div>
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {o.officer}
                          </div>
                          {o.employmentStatus === 'resigned' && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-400">
                              Resigned after Sep 26
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                      {o.department} · {o.role}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {o.ratio90Pct !== undefined ? (
                        <div>
                          <span
                            className={`font-bold ${
                              o.ratio90Pct >= 90
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : o.ratio90Pct >= 80
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {o.ratio90Pct.toFixed(1)}%
                          </span>
                          <div className="text-[10px] text-zinc-500">
                            {o.belowOneCount}/{o.totalContracts}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-900 dark:text-zinc-100">
                      {o.closingDebtor !== undefined ? formatCurrencyRs(o.closingDebtor) : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold ${
                        (o.debtorVariance || 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {o.debtorVariance !== undefined ? formatSignedRs(o.debtorVariance) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-900 dark:text-zinc-100">
                      {o.closingNpl !== undefined ? formatCurrencyRs(o.closingNpl) : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono font-semibold ${
                        (o.nplVariance || 0) >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {o.nplVariance !== undefined ? formatSignedRs(o.nplVariance) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {o.below3RatioPct !== undefined ? (
                        <div>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {o.below3RatioPct.toFixed(1)}%
                          </span>
                          <div className="text-[10px] text-zinc-500">
                            {formatCompactRs(o.below3Collection || 0)}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div>
                        {o.above2Count !== undefined ? `A2: ${o.above2Count}` : '—'}
                      </div>
                      {o.fullPaidRatioPct !== undefined && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          FP {o.fullPaidRatioPct.toFixed(1)}%
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {o.disbursementCases !== undefined ? (
                        <div>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {o.disbursementCases} cases
                          </span>
                          <div className="text-[10px] text-zinc-500">
                            {formatMillions(o.disbursementFinanceAmount)} (MB {o.disbursementMb} · FB{' '}
                            {o.disbursementFb} · TW {o.disbursementTw})
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 sticky left-0 bg-zinc-50 dark:bg-zinc-950 z-10">
                    Officer
                  </th>
                  <th className="py-2.5 px-3">Department</th>
                  {timeline.map((m) => (
                    <th
                      key={m.monthKey}
                      className={`py-2.5 px-3 text-right whitespace-nowrap ${
                        m.isLiveMonth ? 'text-red-700 dark:text-red-400' : ''
                      }`}
                    >
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 tabular-nums">
                {allOfficersInTimeline.map((off) => {
                  const isSel = selectedOfficer?.toLowerCase() === off.officer.toLowerCase();
                  return (
                    <tr
                      key={off.officer}
                      onClick={() =>
                        setSelectedOfficer((prev) =>
                          prev?.toLowerCase() === off.officer.toLowerCase()
                            ? null
                            : off.officer,
                        )
                      }
                      className={`cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-red-50/60 dark:bg-red-950/25'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td className="py-2.5 px-4 sticky left-0 bg-white dark:bg-zinc-900 z-10">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar name={off.officer} sizeClass="w-7 h-7 text-[10px]" />
                          <div>
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {off.officer}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                              {off.role}
                              {off.employmentStatus === 'resigned' &&
                                ` · Resigned (${off.activeThroughMonth})`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                        {off.department}
                      </td>
                      {timeline.map((m) => (
                        <td key={m.monthKey} className="py-2.5 px-3 text-right whitespace-nowrap">
                          {renderTrendCell(m, off.officer)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
