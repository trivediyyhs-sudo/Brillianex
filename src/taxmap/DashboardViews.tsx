import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileWarning,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ARCHITECTURE_STACK,
  GMAPS_SETUP_GUIDE,
  OPENAPI_YAML,
  POSTGIS_SCHEMA_SQL,
  ROADMAP_PHASES,
} from './docsData';
import {
  CONFIDENCE_LABELS,
  formatCompactINR,
  formatINR,
  PAYMENT_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  ROLE_LABELS,
  TAX_TYPE_LABELS,
} from './i18n';
import { EXTERNAL_ADAPTERS, FORECAST_MONTHS, MONTHLY_TREND } from './seedData';
import {
  ALL_TAX_TYPES,
  aggregateCells,
  canRoleViewWard,
  effectiveTaxScope,
  generateCsvExport,
  getCellTotals,
  getWardStats,
  maskOwnerIfSensitive,
  validateCsvProperties,
  validateGeoJsonWards,
} from './taxEngine';
import type {
  AuditEntry,
  Block,
  FilterState,
  ImportValidationResult,
  Language,
  PropertyCell,
  UserSession,
  Ward,
} from './types';

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface WardChartDatum {
  wardId: string;
  label: string;
  shortLabel: string;
  zone: string;
  efficiencyPct: number;
  demand: number;
  collected: number;
  outstanding: number;
}

interface TrendChartDatum {
  month: string;
  collectedCr: number | null;
  projectedCr: number | null;
  targetCr: number | null;
}

function efficiencyColor(pct: number): string {
  if (pct >= 75) return '#16A34A';
  if (pct >= 45) return '#D97706';
  return '#DC2626';
}

function WardEfficiencyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: WardChartDatum }>;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-md border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs text-slate-100 shadow-xl backdrop-blur">
      <div className="font-semibold text-slate-50">{row.label}</div>
      <div className="mb-1.5 text-[11px] text-slate-400">{row.zone}</div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Efficiency</span>
          <span className="font-semibold" style={{ color: efficiencyColor(row.efficiencyPct) }}>
            {row.efficiencyPct}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Demand</span>
          <span className="text-slate-200">{formatCompactINR(row.demand)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Collected</span>
          <span className="text-emerald-400">{formatCompactINR(row.collected)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">Outstanding</span>
          <span className="text-rose-400">{formatCompactINR(row.outstanding)}</span>
        </div>
      </div>
    </div>
  );
}

function MonthlyTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ payload?: TrendChartDatum }>;
  label?: string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-md border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs text-slate-100 shadow-xl backdrop-blur">
      <div className="mb-1.5 font-semibold text-slate-50">
        {label?.endsWith('*') ? `${label.slice(0, -1)} 27 (Forecast)` : label}
      </div>
      <div className="space-y-1 font-mono tabular-nums">
        {row.collectedCr !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Collected</span>
            <span className="text-emerald-400">₹{row.collectedCr.toFixed(1)} Cr</span>
          </div>
        )}
        {row.targetCr !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Target</span>
            <span className="text-amber-400">₹{row.targetCr.toFixed(1)} Cr</span>
          </div>
        )}
        {row.projectedCr !== null && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">Projected</span>
            <span className="text-sky-400">₹{row.projectedCr.toFixed(1)} Cr</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalyticsView({
  wards,
  blocks,
  filteredCells,
  filters,
  session,
  lang,
  onJumpWard,
  onInspectCell,
}: {
  wards: Ward[];
  blocks: Block[];
  filteredCells: PropertyCell[];
  filters: FilterState;
  session: UserSession;
  lang: Language;
  onJumpWard: (wardId: string) => void;
  onInspectCell: (cell: PropertyCell) => void;
}) {
  const taxScope = effectiveTaxScope(session, filters.taxType);
  const overall = useMemo(() => aggregateCells(filteredCells, taxScope), [filteredCells, taxScope]);

  const wardRows = useMemo(
    () =>
      wards
        .filter((w) => canRoleViewWard(session, w.id))
        .map((w) => ({ ward: w, stats: getWardStats(w.id, blocks, taxScope) }))
        .sort((a, b) => b.stats.efficiencyPct - a.stats.efficiencyPct),
    [wards, blocks, session, taxScope]
  );

  const topDefaulters = useMemo(
    () =>
      filteredCells
        .map((cell) => ({ cell, totals: getCellTotals(cell, taxScope) }))
        .filter((r) => r.totals.outstanding > 0)
        .sort((a, b) => b.totals.outstanding - a.totals.outstanding)
        .slice(0, 8),
    [filteredCells, taxScope]
  );

  const wardChartData = useMemo<WardChartDatum[]>(
    () =>
      wardRows.map(({ ward, stats }) => ({
        wardId: ward.id,
        label: `W${ward.wardNumber} · ${lang === 'hi' ? ward.nameHi : ward.name}`,
        shortLabel: `W${ward.wardNumber}`,
        zone: ward.zone,
        efficiencyPct: stats.efficiencyPct,
        demand: stats.totalDemand + stats.totalArrears + stats.totalPenalty,
        collected: stats.totalCollected,
        outstanding: stats.outstanding,
      })),
    [wardRows, lang]
  );

  const trendChartData = useMemo<TrendChartDatum[]>(
    () => [
      ...MONTHLY_TREND.map((m) => ({
        month: m.month,
        collectedCr: m.collectedCr,
        projectedCr: null,
        targetCr: m.targetCr,
      })),
      ...FORECAST_MONTHS.map((f) => ({
        month: f.month.replace(' 27', '*'),
        collectedCr: null,
        projectedCr: f.projectedCr,
        targetCr: null,
      })),
    ],
    []
  );

  return (
    <div className="space-y-6 p-5 md:p-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: lang === 'hi' ? 'कुल मांग' : 'Total Demand', val: formatCompactINR(overall.totalDemand + overall.totalArrears + overall.totalPenalty), sub: `${overall.totalProperties} properties` },
          { label: lang === 'hi' ? 'संग्रहित राजस्व' : 'Collected', val: formatCompactINR(overall.totalCollected), sub: `${overall.paidCount} fully paid`, color: 'text-emerald-400' },
          { label: lang === 'hi' ? 'कुल बकाया' : 'Outstanding Dues', val: formatCompactINR(overall.outstanding), sub: `${overall.unpaidCount} unpaid · ${overall.partialCount} partial`, color: 'text-rose-400' },
          { label: lang === 'hi' ? 'वसूली दक्षता' : 'Collection Efficiency', val: `${overall.efficiencyPct}%`, sub: `FY ${filters.financialYear}`, color: 'text-sky-400' },
          { label: lang === 'hi' ? 'बकाया एवं जुर्माना' : 'Arrears + Penalty', val: formatCompactINR(overall.totalArrears + overall.totalPenalty), sub: `${overall.exemptCount} exempt / sensitive`, color: 'text-amber-400' },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs text-slate-400">{k.label}</div>
            <div className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${k.color ?? 'text-slate-50'}`}>{k.val}</div>
            <div className="mt-1 text-[11px] text-slate-400">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Interactive Recharts Analytics Row */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                {lang === 'hi' ? 'वार्ड-वार वसूली दक्षता (%)' : 'Ward-wise Collection Efficiency (%)'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {lang === 'hi' ? 'मानचित्र पर वार्ड खोलने के लिए किसी भी बार पर क्लिक करें' : 'Click any ward bar to focus it on the map'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" />
                ≥75%
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-600" />
                45–74%
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
                &lt;45%
              </span>
            </div>
          </div>
          <div className="h-64 w-full" aria-label={lang === 'hi' ? 'वार्ड-वार वसूली दक्षता चार्ट' : 'Ward-wise collection efficiency bar chart'}>
            {wardChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wardChartData} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(148,163,184,0.22)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<WardEfficiencyTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Bar
                    dataKey="efficiencyPct"
                    name={lang === 'hi' ? 'वसूली दक्षता' : 'Efficiency'}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const wardId = (data as unknown as { wardId?: string; payload?: WardChartDatum })?.wardId ??
                        (data as unknown as { payload?: WardChartDatum })?.payload?.wardId;
                      if (wardId) onJumpWard(wardId);
                    }}
                  >
                    {wardChartData.map((entry) => (
                      <Cell key={entry.wardId} fill={efficiencyColor(entry.efficiencyPct)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                {lang === 'hi' ? 'चयनित फ़िल्टर के लिए कोई वार्ड उपलब्ध नहीं है' : 'No wards available for the current role scope'}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                {lang === 'hi' ? 'मासिक राजस्व प्रवृत्ति एवं Q4 पूर्वानुमान (₹ Cr)' : 'Monthly Tax Revenue Trend & Q4 Forecast (₹ Cr)'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {lang === 'hi' ? 'लक्ष्य बनाम वास्तविक संग्रह एवं पूर्वानुमान*' : 'Target vs. actual collection and projected months*'}
              </p>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">FY {filters.financialYear}</span>
          </div>
          <div className="h-64 w-full" aria-label={lang === 'hi' ? 'मासिक कर राजस्व प्रवृत्ति चार्ट' : 'Monthly tax revenue trend and forecast chart'}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trendChartData} margin={{ top: 8, right: 12, left: -4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(148,163,184,0.22)' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `₹${v}`}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<MonthlyTrendTooltip />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                <Legend
                  wrapperStyle={{ fontSize: 11, color: '#cbd5e1', paddingTop: 6 }}
                  iconType="circle"
                />
                <Bar
                  dataKey="collectedCr"
                  name={lang === 'hi' ? 'वास्तविक (₹ Cr)' : 'Actual (₹ Cr)'}
                  fill="#16A34A"
                  radius={[3, 3, 0, 0]}
                  barSize={18}
                />
                <Bar
                  dataKey="projectedCr"
                  name={lang === 'hi' ? 'पूर्वानुमान (₹ Cr)' : 'Forecast (₹ Cr)'}
                  fill="#38BDF8"
                  fillOpacity={0.75}
                  radius={[3, 3, 0, 0]}
                  barSize={18}
                />
                <Line
                  type="monotone"
                  dataKey="targetCr"
                  name={lang === 'hi' ? 'लक्ष्य (₹ Cr)' : 'Target (₹ Cr)'}
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#F59E0B', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Ward Leaderboard */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            {lang === 'hi' ? 'वार्ड-वार वसूली लीडरबोर्ड' : 'Ward-wise Collection Leaderboard'}
          </h3>
          <span className="text-xs text-slate-400">Sorted by efficiency % · Click row to view on map</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">Ward</th>
                <th className="py-2 pr-3 text-right font-medium">Demand</th>
                <th className="py-2 pr-3 text-right font-medium">Collected</th>
                <th className="py-2 pr-3 text-right font-medium">Outstanding</th>
                <th className="py-2 text-right font-medium">Efficiency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {wardRows.map(({ ward, stats }) => (
                <tr
                  key={ward.id}
                  onClick={() => onJumpWard(ward.id)}
                  className="cursor-pointer hover:bg-slate-800/50"
                >
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-100">
                      W{ward.wardNumber} · {lang === 'hi' ? ward.nameHi : ward.name}
                    </div>
                    <div className="text-[11px] text-slate-400">{ward.zone}</div>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-200">{formatCompactINR(stats.totalDemand + stats.totalArrears + stats.totalPenalty)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-400">{formatCompactINR(stats.totalCollected)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-rose-400">{formatCompactINR(stats.outstanding)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full"
                          style={{
                            width: `${stats.efficiencyPct}%`,
                            background: efficiencyColor(stats.efficiencyPct),
                          }}
                        />
                      </div>
                      <span className="w-11 text-slate-100">{stats.efficiencyPct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Department / Tax Type breakdown + Top Defaulters */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Demand vs. Collected by Tax Type</h3>
          <div className="space-y-3">
            {ALL_TAX_TYPES.map((tt) => {
              const row = overall.byTaxType[tt];
              const pct = row.demand > 0 ? Math.round((row.collected / row.demand) * 100) : 0;
              return (
                <div key={tt}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{TAX_TYPE_LABELS[tt][lang]}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatCompactINR(row.collected)} / {formatCompactINR(row.demand)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">Top Defaulters (Filtered Scope)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Property / Owner</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 text-right font-medium">Arrears + Penalty</th>
                  <th className="py-2 text-right font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {topDefaulters.map(({ cell, totals }) => (
                  <tr key={cell.id} onClick={() => onInspectCell(cell)} className="cursor-pointer hover:bg-slate-800/50">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-slate-100">{maskOwnerIfSensitive(cell, session)}</div>
                      <div className="text-[11px] font-mono text-slate-400">{cell.propertyId ?? 'UNLINKED'} · {cell.landmark}</div>
                    </td>
                    <td className="py-2 pr-3 text-slate-300">{PROPERTY_TYPE_LABELS[cell.propertyType][lang]}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-amber-400">{formatINR(totals.arrears + totals.penalty)}</td>
                    <td className="py-2 text-right font-mono tabular-nums font-semibold text-rose-400">{formatINR(totals.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Integration Adapters (Mock) */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">Department Integration Adapters (Mock Sandbox)</h3>
          <span className="text-xs text-slate-400">Swap mock drivers for live department endpoints in Phase 2</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          {EXTERNAL_ADAPTERS.map((a) => (
            <div key={a.id} className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-xs font-semibold text-slate-100">{a.name}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{a.department}</div>
              <div className="mt-2 font-mono text-[10px] text-sky-400">{a.protocol}</div>
              <div className="mt-1 font-mono text-[10px] tabular-nums text-slate-400">
                {a.recordsSynced.toLocaleString('en-IN')} records · {a.status === 'connected_mock' ? 'Mock Active' : 'Sandbox'}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PropertiesDirectoryView({
  cells,
  session,
  filters,
  lang,
  onInspectCell,
  onExportCsv,
}: {
  cells: PropertyCell[];
  session: UserSession;
  filters: FilterState;
  lang: Language;
  onInspectCell: (cell: PropertyCell) => void;
  onExportCsv: () => void;
}) {
  const taxScope = effectiveTaxScope(session, filters.taxType);
  const [sortBy, setSortBy] = useState<'outstanding' | 'owner' | 'area'>('outstanding');
  const [onlySensitive, setOnlySensitive] = useState(false);

  const rows = useMemo(() => {
    const filtered = onlySensitive ? cells.filter((c) => c.propertyType === 'sensitive' || Boolean(c.exemptReason)) : cells;
    return filtered
      .map((cell) => ({ cell, totals: getCellTotals(cell, taxScope) }))
      .sort((a, b) => {
        if (sortBy === 'owner') return a.cell.ownerName.localeCompare(b.cell.ownerName);
        if (sortBy === 'area') return b.cell.areaSqm - a.cell.areaSqm;
        return b.totals.outstanding - a.totals.outstanding;
      });
  }, [cells, taxScope, sortBy, onlySensitive]);

  return (
    <div className="space-y-4 p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Property & Parcel Directory ({rows.length})
          </h2>
          <p className="text-xs text-slate-400">
            Click any row to open tax breakdown, payment history, and field verification controls.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlySensitive((v) => !v)}
            className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              onlySensitive
                ? 'border-pink-400/70 bg-pink-500/20 text-pink-100'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Special / Exempt / Sensitive</span>
          </button>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'outstanding' | 'owner' | 'area')}
            className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="outstanding">Sort: Highest Dues</option>
            <option value="owner">Sort: Owner Name</option>
            <option value="area">Sort: Plot Area (m²)</option>
          </select>
          <button
            type="button"
            onClick={() => {
              triggerDownload('karsetu-lucknow-properties.csv', generateCsvExport(cells, session, taxScope), 'text/csv;charset=utf-8');
              onExportCsv();
            }}
            className="flex items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/70">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <th className="px-3 py-2.5 font-medium">Property ID</th>
              <th className="px-3 py-2.5 font-medium">Owner / Facility</th>
              <th className="px-3 py-2.5 font-medium">Type</th>
              <th className="px-3 py-2.5 font-medium">Confidence</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Area</th>
              <th className="px-3 py-2.5 text-right font-medium">Demand</th>
              <th className="px-3 py-2.5 text-right font-medium">Outstanding</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {rows.map(({ cell, totals }) => (
              <tr key={cell.id} onClick={() => onInspectCell(cell)} className="cursor-pointer hover:bg-slate-800/50">
                <td className="px-3 py-2.5 font-mono text-[11px] text-sky-300">{cell.propertyId ?? 'ESTIMATED'}</td>
                <td className="px-3 py-2.5">
                  <div className="font-medium text-slate-100">{maskOwnerIfSensitive(cell, session)}</div>
                  <div className="text-[11px] text-slate-400">{cell.address}</div>
                </td>
                <td className="px-3 py-2.5 text-slate-300">{PROPERTY_TYPE_LABELS[cell.propertyType][lang]}</td>
                <td className="px-3 py-2.5 text-slate-300">{CONFIDENCE_LABELS[cell.confidence][lang]}</td>
                <td className="px-3 py-2.5">
                  <span
                    className={`font-medium ${
                      totals.status === 'paid'
                        ? 'text-emerald-400'
                        : totals.status === 'partial'
                          ? 'text-amber-400'
                          : totals.status === 'exempt'
                            ? 'text-slate-400'
                            : 'text-rose-400'
                    }`}
                  >
                    {PAYMENT_STATUS_LABELS[totals.status][lang]}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">{cell.areaSqm} m²</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">{formatINR(totals.demand)}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-rose-400">{formatINR(totals.outstanding)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BulkImportView({
  onImportWards,
  onLogImport,
}: {
  onImportWards: (newWards: Ward[]) => void;
  onLogImport: (detail: string) => void;
}) {
  const [kind, setKind] = useState<'wards' | 'properties'>('wards');
  const [rawText, setRawText] = useState('');
  const [result, setResult] = useState<ImportValidationResult | null>(null);
  const [appliedMsg, setAppliedMsg] = useState('');

  const loadSampleGeoJson = () => {
    setKind('wards');
    setRawText(
      JSON.stringify(
        {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {
                ward_number: 67,
                name: 'Indira Nagar (Sample)',
                name_hi: 'इंदिरा नगर',
                zone: 'Zone 5 · North-East',
                population: 41200,
                households: 8300,
                is_dense: false,
              },
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [80.972, 26.889],
                    [80.996, 26.888],
                    [80.995, 26.871],
                    [80.971, 26.872],
                    [80.972, 26.889],
                  ],
                ],
              },
            },
          ],
        },
        null,
        2
      )
    );
    setResult(null);
    setAppliedMsg('');
  };

  const loadSampleCsv = () => {
    setKind('properties');
    setRawText(
      `property_id,owner_name,address,amount_due,water_id,electricity_id\nLMC-IMP-101,Mohan Lal Gupta,"14, Rakabganj, Lucknow",18500,JS-99012,LESA-77123\nLMC-IMP-102,,Missing Owner Test,-400,JS-99013,LESA-77124`
    );
    setResult(null);
    setAppliedMsg('');
  };

  const handleValidate = () => {
    const res = kind === 'wards' ? validateGeoJsonWards(rawText) : validateCsvProperties(rawText);
    setResult(res);
    setAppliedMsg('');
  };

  const handleApply = () => {
    if (!result || result.validCount === 0) return;
    if (result.kind === 'wards' && result.previewWards) {
      onImportWards(result.previewWards);
      onLogImport(`Imported ${result.previewWards.length} ward polygon(s) via GeoJSON.`);
      setAppliedMsg(`Imported ${result.previewWards.length} ward polygon(s) onto the live Lucknow map.`);
    } else {
      onLogImport(`Validated CSV batch of ${result.validCount} property rows (${result.errors.length} errors flagged).`);
      setAppliedMsg(`Queued ${result.validCount} valid property records for linking.`);
    }
  };

  return (
    <div className="space-y-5 p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Bulk Import & GeoJSON Ward Loader</h2>
          <p className="text-xs text-slate-400">
            Upload official Lucknow Municipal Corporation ward GeoJSON or property/payment CSVs with row-level validation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadSampleGeoJson}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Load Sample LMC Ward GeoJSON
          </button>
          <button
            type="button"
            onClick={loadSampleCsv}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Load Sample CSV (with Error)
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setKind('wards')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${kind === 'wards' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
            >
              Ward GeoJSON
            </button>
            <button
              type="button"
              onClick={() => setKind('properties')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${kind === 'properties' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
            >
              Properties / Payments CSV
            </button>
          </div>
          <input
            type="file"
            accept=".json,.geojson,.csv,.txt"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then((txt) => {
                setRawText(txt);
                setResult(null);
              });
            }}
            className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-100"
          />
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={12}
            placeholder={kind === 'wards' ? 'Paste GeoJSON FeatureCollection here...' : 'Paste CSV rows here...'}
            className="w-full rounded-md border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleValidate}
            disabled={!rawText.trim()}
            className="flex items-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Validate Payload</span>
          </button>
        </div>

        <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="text-sm font-semibold text-slate-100">Validation Report</h3>
          {!result && (
            <p className="text-xs text-slate-400">
              Load a sample or upload a GeoJSON/CSV file and click Validate Payload to preview valid features and row errors.
            </p>
          )}
          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-mono text-slate-300">Total: {result.totalRows}</span>
                <span className="flex items-center gap-1 font-mono text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Valid: {result.validCount}
                </span>
                <span className="flex items-center gap-1 font-mono text-rose-400">
                  <FileWarning className="h-3.5 w-3.5" /> Errors: {result.errors.length}
                </span>
              </div>
              {result.errors.length > 0 && (
                <div className="rounded-md border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
                  {result.errors.map((err, i) => (
                    <div key={i}>Row {err.row}: {err.message}</div>
                  ))}
                </div>
              )}
              {result.validCount > 0 && (
                <button
                  type="button"
                  onClick={handleApply}
                  className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Apply {result.validCount} Valid Record(s)
                </button>
              )}
              {appliedMsg && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-950/30 p-2.5 text-xs text-emerald-200">
                  {appliedMsg}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuditLogView({ entries, lang }: { entries: AuditEntry[]; lang: Language }) {
  return (
    <div className="space-y-4 p-5 md:p-6">
      <div>
        <h2 className="text-base font-semibold text-slate-100">Immutable Audit Trail ({entries.length})</h2>
        <p className="text-xs text-slate-400">
          Append-only log capturing logins, role switches, views, geometry edits, rate overrides, reminders, exports, and payments (DPDP Act 2023 ready).
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/70">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <th className="px-3 py-2.5 font-medium">Timestamp</th>
              <th className="px-3 py-2.5 font-medium">Actor</th>
              <th className="px-3 py-2.5 font-medium">Role</th>
              <th className="px-3 py-2.5 font-medium">Action</th>
              <th className="px-3 py-2.5 font-medium">Target</th>
              <th className="px-3 py-2.5 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                  {new Date(e.timestamp).toLocaleString('en-IN')}
                </td>
                <td className="px-3 py-2 font-medium text-slate-100 whitespace-nowrap">{e.actor}</td>
                <td className="px-3 py-2 text-slate-300 whitespace-nowrap">{ROLE_LABELS[e.role][lang]}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-sky-400 whitespace-nowrap">{e.action}</td>
                <td className="px-3 py-2 text-slate-200">{e.target}</td>
                <td className="px-3 py-2 text-slate-400">{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SpecsAndApiView() {
  const [copied, setCopied] = useState<string>('');
  const copy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(''), 1800);
  };

  return (
    <div className="space-y-6 p-5 md:p-6">
      {/* Architecture table */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="mb-3 text-base font-semibold text-slate-100">1. Cross-Platform Architecture & Stack Justification</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-4 font-medium">Layer</th>
                <th className="py-2 pr-4 font-medium">Recommended Stack</th>
                <th className="py-2 font-medium">Justification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {ARCHITECTURE_STACK.map((r) => (
                <tr key={r.layer}>
                  <td className="py-2.5 pr-4 font-medium text-sky-300 whitespace-nowrap">{r.layer}</td>
                  <td className="py-2.5 pr-4 font-medium text-slate-100">{r.choice}</td>
                  <td className="py-2.5 text-slate-300">{r.justification}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ER Diagram SVG */}
      <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="mb-3 text-base font-semibold text-slate-100">2. PostGIS Entity-Relationship Diagram</h2>
        <svg viewBox="0 0 860 210" className="w-full" role="img" aria-label="KarSetu PostGIS entity relationship diagram">
          <defs>
            <marker id="er-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
            </marker>
          </defs>
          {[
            { x: 14, y: 24, w: 120, h: 66, title: 'wards', cols: ['id (PK)', 'ward_number', 'geom MultiPolygon'] },
            { x: 168, y: 24, w: 132, h: 66, title: 'blocks', cols: ['id (PK) · ward_id', 'rotation_deg · rows×cols', 'avg_rate · geom Poly'] },
            { x: 334, y: 24, w: 140, h: 66, title: 'properties', cols: ['id (PK) · block_id', 'owner_enc · type', 'confidence · geom Poly'] },
            { x: 508, y: 24, w: 132, h: 66, title: 'tax_accounts', cols: ['id (PK) · prop_id', 'tax_type', 'consumer_no'] },
            { x: 674, y: 24, w: 124, h: 66, title: 'demands', cols: ['id (PK) · acc_id', 'amount_due · FY', 'arrears · penalty'] },
            { x: 674, y: 122, w: 124, h: 62, title: 'payments', cols: ['id (PK) · demand_id', 'amount_paid', 'receipt_no · mode'] },
            { x: 334, y: 122, w: 140, h: 62, title: 'survey_logs', cols: ['id (PK) · prop_id', 'surveyor_id', 'gps_point · photos'] },
            { x: 14, y: 122, w: 132, h: 62, title: 'users / roles', cols: ['id (PK) · dept_id', 'role_code · MFA'] },
            { x: 168, y: 122, w: 132, h: 62, title: 'audit_logs', cols: ['id (append-only)', 'actor · action', 'target · created_at'] },
          ].map((b) => (
            <g key={b.title}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="6" fill="#0f172a" stroke="#334155" strokeWidth="1.2" />
              <rect x={b.x} y={b.y} width={b.w} height="20" rx="6" fill="#1e293b" />
              <text x={b.x + 8} y={b.y + 13} fontSize="10.5" fontWeight="700" fill="#38bdf8">{b.title}</text>
              {b.cols.map((c, ci) => (
                <text key={c} x={b.x + 8} y={b.y + 33 + ci * 13} fontSize="9.2" fill="#cbd5e1">{c}</text>
              ))}
            </g>
          ))}
          <line x1="134" y1="57" x2="168" y2="57" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="300" y1="57" x2="334" y2="57" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="474" y1="57" x2="508" y2="57" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="640" y1="57" x2="674" y2="57" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="736" y1="90" x2="736" y2="122" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="404" y1="90" x2="404" y2="122" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
          <line x1="146" y1="153" x2="168" y2="153" stroke="#38bdf8" strokeWidth="1.3" markerEnd="url(#er-arrow)" />
        </svg>
      </div>

      {/* SQL + OpenAPI side by side */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">PostGIS Migration SQL (v001)</h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => copy('sql', POSTGIS_SCHEMA_SQL)}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <Copy className="h-3 w-3" /> {copied === 'sql' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => triggerDownload('karsetu_postgis_v001.sql', POSTGIS_SCHEMA_SQL, 'text/sql')}
                className="flex items-center gap-1 rounded bg-sky-500 px-2 py-1 text-[11px] font-semibold text-slate-950"
              >
                <Download className="h-3 w-3" /> .sql
              </button>
            </div>
          </div>
          <pre className="max-h-72 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-[10.5px] leading-relaxed text-slate-300">
            {POSTGIS_SCHEMA_SQL}
          </pre>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">OpenAPI 3.1 Specification</h3>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => copy('yaml', OPENAPI_YAML)}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <Copy className="h-3 w-3" /> {copied === 'yaml' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => triggerDownload('karsetu_openapi_v1.yaml', OPENAPI_YAML, 'text/yaml')}
                className="flex items-center gap-1 rounded bg-sky-500 px-2 py-1 text-[11px] font-semibold text-slate-950"
              >
                <Download className="h-3 w-3" /> .yaml
              </button>
            </div>
          </div>
          <pre className="max-h-72 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-[10.5px] leading-relaxed text-slate-300">
            {OPENAPI_YAML}
          </pre>
        </div>
      </div>

      {/* Google Maps setup + Roadmap */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-100">3. Google Maps API Key & Deployment Guide</h3>
          <pre className="overflow-auto whitespace-pre-wrap rounded-md bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
            {GMAPS_SETUP_GUIDE}
          </pre>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-100">4. Phased Implementation Roadmap</h3>
          <div className="space-y-3">
            {ROADMAP_PHASES.map((rp) => (
              <div key={rp.phase} className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-xs font-semibold text-emerald-400">{rp.phase}</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-300">
                  {rp.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
