import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BadgeDollarSign,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Lock,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AersMetadata,
  AersRecord,
  FbIncentiveColumnMapping,
  FbIncentiveReportDataset,
  FbIncentiveSheetData,
} from '../types/recovery';
import {
  exportFbIncentiveReportWorkbook,
  parseFbIncentiveWorkbook,
} from '../utils/fbIncentiveParser';
import { formatCompactRs, formatCurrencyRs } from '../utils/recoveryEngine';
import { useLanguage } from '../contexts/LanguageContext';
import { UserAvatar } from './UserAvatar';

interface FbIncentivePanelProps {
  aersRecords: AersRecord[];
  aersMeta: AersMetadata | null;
  fbReport: FbIncentiveReportDataset | null;
  isAdmin: boolean;
  isDark: boolean;
  onUploadFbReport: (report: FbIncentiveReportDataset) => Promise<void> | void;
  onUpdateCustomMapping: (
    sheetName: string,
    mapping: FbIncentiveColumnMapping,
  ) => void;
  onClearFbReport: () => Promise<void> | void;
}

interface GroupedOfficerIncentive {
  officer: string;
  rowCount: number;
  casesCount: number;
  paidCount: number;
  target: number;
  achieved: number;
  pctAvg: number;
  grossIncentive: number;
  deduction: number;
  netIncentive: number;
}

const PAGE_SIZE = 30;

function formatCellDisplay(
  val: string | number | undefined,
  header: string,
  sheet: FbIncentiveSheetData,
): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'string') return val;
  if (sheet.pctColumns.includes(header)) {
    const pct = val > 0 && val <= 1.5 ? val * 100 : val;
    return `${pct.toFixed(1)}%`;
  }
  if (sheet.currencyColumns.includes(header)) {
    return formatCurrencyRs(val);
  }
  return Number.isInteger(val) ? val.toLocaleString() : val.toFixed(2);
}

export function FbIncentivePanel({
  fbReport,
  isAdmin,
  isDark,
  onUploadFbReport,
  onUpdateCustomMapping,
  onClearFbReport,
}: FbIncentivePanelProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOfficerFilter, setSelectedOfficerFilter] = useState<string>('ALL');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [showMapper, setShowMapper] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const activeSheet = useMemo<FbIncentiveSheetData | null>(() => {
    if (!fbReport || !fbReport.sheets.length) return null;
    if (selectedSheetName) {
      const match = fbReport.sheets.find((s) => s.sheetName === selectedSheetName);
      if (match) return match;
    }
    return fbReport.sheets[0];
  }, [fbReport, selectedSheetName]);

  const effectiveMapping = useMemo<FbIncentiveColumnMapping>(() => {
    if (!activeSheet) return {};
    const custom = fbReport?.customMappings?.[activeSheet.sheetName];
    return {
      ...activeSheet.detectedMapping,
      ...(custom || {}),
    };
  }, [activeSheet, fbReport]);

  const officerGroups = useMemo<GroupedOfficerIncentive[]>(() => {
    if (!activeSheet) return [];
    const m = effectiveMapping;
    const dimCol = m.officerCol || m.productCol || activeSheet.headers[0];
    if (!dimCol) return [];

    const map = new Map<string, GroupedOfficerIncentive & { pctSum: number; pctN: number }>();

    for (const row of activeSheet.rows) {
      const rawDim = String(row[dimCol] ?? '').trim() || 'Unspecified';
      const curr = map.get(rawDim) ?? {
        officer: rawDim,
        rowCount: 0,
        casesCount: 0,
        paidCount: 0,
        target: 0,
        achieved: 0,
        pctAvg: 0,
        grossIncentive: 0,
        deduction: 0,
        netIncentive: 0,
        pctSum: 0,
        pctN: 0,
      };
      curr.rowCount += 1;

      const numVal = (col?: string) =>
        col && typeof row[col] === 'number' ? (row[col] as number) : 0;

      curr.casesCount += m.casesCountCol ? numVal(m.casesCountCol) : 1;
      curr.paidCount += numVal(m.paidCountCol);
      curr.target += numVal(m.targetCol);
      curr.achieved += numVal(m.achievedCol);
      curr.grossIncentive += numVal(m.grossIncentiveCol);
      curr.deduction += numVal(m.deductionCol);
      curr.netIncentive += m.netIncentiveCol
        ? numVal(m.netIncentiveCol)
        : numVal(m.grossIncentiveCol);

      if (m.achievementPctCol && typeof row[m.achievementPctCol] === 'number') {
        const rawPct = row[m.achievementPctCol] as number;
        curr.pctSum += rawPct > 0 && rawPct <= 1.5 ? rawPct * 100 : rawPct;
        curr.pctN += 1;
      }

      map.set(rawDim, curr);
    }

    return Array.from(map.values())
      .map((g) => ({
        officer: g.officer,
        rowCount: g.rowCount,
        casesCount: g.casesCount,
        paidCount: g.paidCount,
        target: g.target,
        achieved: g.achieved,
        pctAvg:
          g.pctN > 0
            ? Math.round((g.pctSum / g.pctN) * 10) / 10
            : g.target > 0
              ? Math.round((g.achieved / g.target) * 1000) / 10
              : 0,
        grossIncentive: g.grossIncentive,
        deduction: g.deduction,
        netIncentive: g.netIncentive,
      }))
      .sort(
        (a, b) =>
          b.netIncentive - a.netIncentive ||
          b.achieved - a.achieved ||
          b.casesCount - a.casesCount,
      );
  }, [activeSheet, effectiveMapping]);

  const kpiSummary = useMemo(() => {
    if (!activeSheet) {
      return {
        rowCount: 0,
        officerCount: 0,
        casesTotal: 0,
        targetTotal: 0,
        achievedTotal: 0,
        avgPct: 0,
        netIncentiveTotal: 0,
      };
    }
    const m = effectiveMapping;
    const sumCol = (col?: string) =>
      col ? activeSheet.columnTotals[col] ?? 0 : 0;

    const casesTotal = m.casesCountCol
      ? sumCol(m.casesCountCol)
      : activeSheet.rows.length;
    const targetTotal = sumCol(m.targetCol);
    const achievedTotal = sumCol(m.achievedCol);
    const netIncentiveTotal = m.netIncentiveCol
      ? sumCol(m.netIncentiveCol)
      : sumCol(m.grossIncentiveCol);

    let avgPct = 0;
    if (targetTotal > 0 && achievedTotal > 0) {
      avgPct = Math.round((achievedTotal / targetTotal) * 1000) / 10;
    } else if (m.achievementPctCol) {
      let sum = 0;
      let n = 0;
      for (const r of activeSheet.rows) {
        const v = r[m.achievementPctCol];
        if (typeof v === 'number') {
          sum += v > 0 && v <= 1.5 ? v * 100 : v;
          n += 1;
        }
      }
      avgPct = n > 0 ? Math.round((sum / n) * 10) / 10 : 0;
    }

    return {
      rowCount: activeSheet.rows.length,
      officerCount: officerGroups.length,
      casesTotal,
      targetTotal,
      achievedTotal,
      avgPct,
      netIncentiveTotal,
    };
  }, [activeSheet, effectiveMapping, officerGroups]);

  const filteredRows = useMemo(() => {
    if (!activeSheet) return [];
    const m = effectiveMapping;
    const dimCol = m.officerCol || m.productCol || activeSheet.headers[0];
    const q = searchQuery.trim().toLowerCase();

    const base = activeSheet.rows.filter((row) => {
      if (selectedOfficerFilter !== 'ALL' && dimCol) {
        const val = String(row[dimCol] ?? '').trim() || 'Unspecified';
        if (val !== selectedOfficerFilter) return false;
      }
      if (!q) return true;
      return activeSheet.headers.some((h) =>
        String(row[h] ?? '').toLowerCase().includes(q),
      );
    });

    if (sortCol && activeSheet.headers.includes(sortCol)) {
      return [...base].sort((a, b) => {
        const av = a[sortCol] ?? '';
        const bv = b[sortCol] ?? '';
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        return sortDir === 'asc'
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });
    }
    return base;
  }, [activeSheet, effectiveMapping, selectedOfficerFilter, searchQuery, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pagedRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const chartData = useMemo(() => {
    return officerGroups.slice(0, 14).map((g) => ({
      name: g.officer,
      incentiveK: Math.round((g.netIncentive / 1000) * 10) / 10,
      achievedM: Math.round((g.achieved / 1_000_000) * 100) / 100,
      targetM: Math.round((g.target / 1_000_000) * 100) / 100,
      cases: g.casesCount,
    }));
  }, [officerGroups]);

  const handleFilePicked = async (file: File) => {
    setUploadError(null);
    setIsParsing(true);
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseFbIncentiveWorkbook(buf, file.name, file.size);
      setSelectedSheetName(parsed.sheets[0]?.sheetName || '');
      setSelectedOfficerFilter('ALL');
      setSearchQuery('');
      setSortCol('');
      setPage(1);
      await onUploadFbReport(parsed);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to parse FB Incentive workbook.',
      );
    } finally {
      setIsParsing(false);
    }
  };

  const axisColor = isDark ? '#a1a1aa' : '#52525b';
  const gridColor = isDark ? '#27272a' : '#e4e4e7';
  const tooltipBg = isDark ? '#18181b' : '#ffffff';
  const tooltipBorder = isDark ? '#3f3f46' : '#e4e4e7';

  return (
    <div className="space-y-6">
      {/* Header Hero */}
      <section
        aria-label="FB Incentive Command Header"
        className="bg-gradient-to-br from-zinc-900 via-zinc-900 to-red-950 text-white border border-red-900/40 rounded-2xl p-6 shadow-lg relative overflow-hidden"
      >
        <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-red-600 via-red-400 to-amber-400" />
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-300">
              <BadgeDollarSign className="w-3.5 h-3.5" />
              Dedicated FB Incentive Report Module · Independent File Upload
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
              {t('fbTitle')}
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Upload your dedicated FB Incentive Excel/CSV report separately from the main AERS/MRP portfolio file. Uploading a new FB report automatically replaces the previous FB dataset and syncs live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFilePicked(f);
                e.target.value = '';
              }}
            />

            {isAdmin ? (
              <button
                type="button"
                disabled={isParsing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-md transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {isParsing
                  ? 'Reading FB Report...'
                  : fbReport
                    ? 'Replace FB Report (.xlsx/.csv)'
                    : 'Upload FB Report (.xlsx/.csv)'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-zinc-200">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                Admin Upload · Live View-Only
              </span>
            )}

            {fbReport && (
              <button
                type="button"
                onClick={() =>
                  exportFbIncentiveReportWorkbook(fbReport, activeSheet?.sheetName)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Export .xlsx
              </button>
            )}
          </div>
        </div>

        {/* File Status & Live KPI Strip */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10 tabular-nums">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="text-[10px] text-zinc-400 uppercase font-semibold">
              {fbReport ? 'Officers / Groups' : 'Report Status'}
            </div>
            <div className="mt-1 text-lg font-mono font-bold text-white">
              {fbReport ? kpiSummary.officerCount.toLocaleString() : 'Awaiting Upload'}
            </div>
            <div className="text-[10px] text-zinc-400 truncate mt-0.5">
              {fbReport ? `${kpiSummary.rowCount} rows · ${fbReport.fileName}` : 'Upload separate FB Excel'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="text-[10px] text-zinc-400 uppercase font-semibold">
              {effectiveMapping.casesCountCol ? 'Total FB Cases / Count' : 'Total Rows Loaded'}
            </div>
            <div className="mt-1 text-lg font-mono font-bold text-amber-300">
              {fbReport ? kpiSummary.casesTotal.toLocaleString() : '—'}
            </div>
            <div className="text-[10px] text-zinc-400 mt-0.5">
              {fbReport?.periodLabel || activeSheet?.periodLabel || 'Current FB Period'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="text-[10px] text-zinc-400 uppercase font-semibold">
              Achieved Volume / Avg %
            </div>
            <div className="mt-1 text-lg font-mono font-bold text-sky-300">
              {fbReport
                ? kpiSummary.achievedTotal > 0
                  ? formatCompactRs(kpiSummary.achievedTotal)
                  : kpiSummary.avgPct > 0
                    ? `${kpiSummary.avgPct.toFixed(1)}%`
                    : '—'
                : '—'}
            </div>
            <div className="text-[10px] text-zinc-400 mt-0.5">
              {kpiSummary.targetTotal > 0
                ? `Target ${formatCompactRs(kpiSummary.targetTotal)} (${kpiSummary.avgPct.toFixed(1)}%)`
                : 'Auto-detected from sheet'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <div className="text-[10px] text-zinc-400 uppercase font-semibold">
              Total Net FB Incentive
            </div>
            <div className="mt-1 text-lg font-mono font-bold text-emerald-300">
              {fbReport && kpiSummary.netIncentiveTotal !== 0
                ? formatCompactRs(kpiSummary.netIncentiveTotal)
                : fbReport
                  ? 'Map Column'
                  : '—'}
            </div>
            <div className="text-[10px] text-zinc-400 mt-0.5">
              {effectiveMapping.netIncentiveCol
                ? `Col: ${effectiveMapping.netIncentiveCol}`
                : 'Select payout column if needed'}
            </div>
          </div>
        </div>
      </section>

      {uploadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="p-1 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty State Upload Dropzone */}
      {!fbReport || !activeSheet ? (
        <section className="bg-white dark:bg-zinc-900 border-2 border-dashed border-zinc-300 dark:border-zinc-700 rounded-2xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Upload Your Separate FB Incentive Report
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              This workspace reads its own standalone Excel (<code>.xlsx</code>, <code>.xls</code>) or <code>.csv</code> file — completely separate from the daily AERS/MRP upload. All sheets, officer payouts, targets, and contract rows are automatically parsed and synced.
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              disabled={isParsing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-600 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Upload className="w-4 h-4" />
              {isParsing ? 'Processing...' : 'Select FB Incentive Excel / CSV'}
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <Lock className="w-3.5 h-3.5" />
              Login as Admin to upload the FB Incentive report.
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Sheet Switcher + Column Mapper & Admin Controls */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {fbReport.sheets.map((s) => {
                const active = s.sheetName === activeSheet.sheetName;
                return (
                  <button
                    key={s.sheetName}
                    type="button"
                    onClick={() => {
                      setSelectedSheetName(s.sheetName);
                      setSelectedOfficerFilter('ALL');
                      setSearchQuery('');
                      setSortCol('');
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      active
                        ? 'bg-red-700 border-red-700 text-white'
                        : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {s.sheetName} ({s.rows.length})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowMapper((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                    showMapper
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Map Columns
                </button>
              )}

              {isAdmin && (
                confirmClear ? (
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmClear(false);
                        onClearFbReport();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
                    >
                      Confirm Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear FB Report
                  </button>
                )
              )}
            </div>
          </div>

          {/* Optional Column Mapping Adjuster */}
          {showMapper && isAdmin && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Adjust Column Mapping · {activeSheet.sheetName}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMapper(false)}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  Done
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                {(
                  [
                    { key: 'officerCol', label: 'Officer / Name' },
                    { key: 'casesCountCol', label: 'Cases / Count' },
                    { key: 'targetCol', label: 'Target / Budget' },
                    { key: 'achievedCol', label: 'Achieved / Volume' },
                    { key: 'achievementPctCol', label: 'Achievement %' },
                    { key: 'netIncentiveCol', label: 'Net Incentive (Rs.)' },
                  ] as const
                ).map((field) => (
                  <label key={field.key} className="space-y-1 block">
                    <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                      {field.label}
                    </span>
                    <select
                      value={effectiveMapping[field.key] || ''}
                      onChange={(e) =>
                        onUpdateCustomMapping(activeSheet.sheetName, {
                          ...effectiveMapping,
                          [field.key]: e.target.value || undefined,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="">— Auto / None —</option>
                      {activeSheet.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Chart + Officer Leaderboard Grid */}
          {chartData.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
              {/* Officer Incentive Chart */}
              <div className="xl:col-span-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-red-700 dark:text-red-400" />
                    <div>
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {kpiSummary.netIncentiveTotal !== 0
                          ? 'Officer FB Incentive Breakdown (Rs. Thousands)'
                          : 'Officer FB Volume Breakdown'}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Sheet: {activeSheet.sheetName} · Click any officer on the right to filter table
                      </p>
                    </div>
                  </div>
                </div>

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: axisColor, fontSize: 11 }}
                        axisLine={{ stroke: gridColor }}
                        tickLine={false}
                        interval={0}
                        angle={-20}
                        textAnchor="end"
                      />
                      <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: tooltipBg,
                          borderColor: tooltipBorder,
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      {kpiSummary.netIncentiveTotal !== 0 ? (
                        <Bar
                          dataKey="incentiveK"
                          name="Net Incentive (Rs. k)"
                          fill="#b91c1c"
                          radius={[4, 4, 0, 0]}
                        />
                      ) : kpiSummary.achievedTotal > 0 ? (
                        <>
                          <Bar
                            dataKey="targetM"
                            name="Target (Rs. M)"
                            fill="#94a3b8"
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="achievedM"
                            name="Achieved (Rs. M)"
                            fill="#10b981"
                            radius={[4, 4, 0, 0]}
                          />
                        </>
                      ) : (
                        <Bar
                          dataKey="cases"
                          name="Cases / Count"
                          fill="#b91c1c"
                          radius={[4, 4, 0, 0]}
                        />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Officer / Group Leaderboard */}
              <div className="xl:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-red-700 dark:text-red-400" />
                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      Officer Summary ({officerGroups.length})
                    </h3>
                  </div>
                  {selectedOfficerFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOfficerFilter('ALL');
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:underline"
                    >
                      <X className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto max-h-72 divide-y divide-zinc-200 dark:divide-zinc-800 tabular-nums">
                  {officerGroups.map((g, idx) => {
                    const active = selectedOfficerFilter === g.officer;
                    return (
                      <button
                        key={g.officer}
                        type="button"
                        onClick={() => {
                          setSelectedOfficerFilter((prev) =>
                            prev === g.officer ? 'ALL' : g.officer,
                          );
                          setPage(1);
                        }}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-red-50 dark:bg-red-950/40'
                            : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-[11px] font-bold text-zinc-400 w-5">
                            #{idx + 1}
                          </span>
                          <UserAvatar name={g.officer} sizeClass="w-7 h-7 text-[9px]" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                              {g.officer}
                            </div>
                            <div className="text-[10px] text-zinc-500 font-mono">
                              {g.casesCount} cases
                              {g.pctAvg > 0 ? ` · ${g.pctAvg.toFixed(1)}%` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono shrink-0">
                          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            {g.netIncentive !== 0
                              ? formatCurrencyRs(g.netIncentive)
                              : g.achieved > 0
                                ? formatCompactRs(g.achieved)
                                : `${g.casesCount}`}
                          </div>
                          {g.achieved > 0 && g.netIncentive !== 0 && (
                            <div className="text-[10px] text-zinc-500">
                              Vol {formatCompactRs(g.achieved)}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Full Uploaded FB Sheet Explorer Table */}
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  FB Incentive Sheet Data — {activeSheet.sheetName}
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Showing {filteredRows.length.toLocaleString()} of {activeSheet.rows.length.toLocaleString()} records
                  {selectedOfficerFilter !== 'ALL' ? ` · Filtered: ${selectedOfficerFilter}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedOfficerFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOfficerFilter('ALL');
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900"
                  >
                    <Filter className="w-3 h-3" />
                    {selectedOfficerFilter}
                    <X className="w-3 h-3" />
                  </button>
                )}

                <div className="relative w-60">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search officer, contract, column..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-600"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {activeSheet.headers.map((h) => {
                      const isNum = activeSheet.numericColumns.includes(h);
                      return (
                        <th
                          key={h}
                          className={`py-2.5 px-3 whitespace-nowrap ${
                            isNum ? 'text-right' : 'text-left'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (sortCol === h) {
                                setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                              } else {
                                setSortCol(h);
                                setSortDir(isNum ? 'desc' : 'asc');
                              }
                            }}
                            className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                          >
                            <span>{h}</span>
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 tabular-nums">
                  {pagedRows.map((row, rIdx) => (
                    <tr
                      key={`fb_row_${(page - 1) * PAGE_SIZE + rIdx}`}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40"
                    >
                      {activeSheet.headers.map((h) => {
                        const isNum = activeSheet.numericColumns.includes(h);
                        const isNetCol = h === effectiveMapping.netIncentiveCol;
                        const isOfficerCol = h === effectiveMapping.officerCol;
                        const val = row[h];
                        return (
                          <td
                            key={h}
                            className={`py-2.5 px-3 whitespace-nowrap ${
                              isNum ? 'text-right font-mono' : 'text-left'
                            } ${
                              isNetCol
                                ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                : 'text-zinc-800 dark:text-zinc-200'
                            }`}
                          >
                            {isOfficerCol && val ? (
                              <div className="inline-flex items-center gap-2">
                                <UserAvatar name={String(val)} sizeClass="w-5 h-5 text-[8px]" />
                                <span className="font-semibold">{String(val)}</span>
                              </div>
                            ) : (
                              formatCellDisplay(val, h, activeSheet)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 flex items-center justify-between text-xs">
                <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                  Page {page} of {totalPages} ({filteredRows.length.toLocaleString()} rows)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
