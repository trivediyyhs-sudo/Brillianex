import { useState } from 'react';
import {
  Bell,
  Download,
  FileText,
  Merge,
  Split,
  UserCheck,
  X,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import {
  CONFIDENCE_LABELS,
  formatINR,
  PAYMENT_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  TAX_TYPE_LABELS,
} from './i18n';
import {
  ALL_TAX_TYPES,
  autoEstimateGrid,
  canRoleEditTax,
  canRoleModifyGeometry,
  computeBlockAverageRate,
  effectiveTaxScope,
  generateCsvExport,
  getBlockStats,
  getCellTotals,
  getWardStats,
  maskOwnerIfSensitive,
} from './taxEngine';
import type {
  Block,
  ColorConfig,
  ConfidenceLevel,
  Language,
  PropertyCell,
  TaxType,
  UserSession,
  Ward,
} from './types';

export function WardInspector({
  ward,
  blocks,
  session,
  taxFilter,
  lang,
  onClose,
  onSelectBlock,
  onExportWard,
}: {
  ward: Ward;
  blocks: Block[];
  session: UserSession;
  taxFilter: TaxType | 'all';
  lang: Language;
  onClose: () => void;
  onSelectBlock: (blockId: string) => void;
  onExportWard: () => void;
}) {
  const taxScope = effectiveTaxScope(session, taxFilter);
  const wardBlocks = blocks.filter((b) => b.wardId === ward.id);
  const stats = getWardStats(ward.id, blocks, taxScope);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between border-b border-slate-800 p-4">
        <div>
          <div className="text-[11px] font-medium text-sky-400">
            Ward {ward.wardNumber} · {ward.zone}
          </div>
          <h3 className="text-base font-semibold text-white">
            {lang === 'hi' ? ward.nameHi : ward.name}
          </h3>
          <div className="mt-0.5 text-xs text-slate-400">
            {ward.population.toLocaleString('en-IN')} pop · {ward.households.toLocaleString('en-IN')} households
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close panel" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {ward.isDenseOldCity && (
          <div className="rounded-md border border-amber-500/30 bg-amber-950/25 p-2.5 text-amber-200">
            Dense / unmapped old-city ward — uses hierarchical rectangular blocks with estimated parcel grids.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Total Demand</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">{formatINR(stats.totalDemand + stats.totalArrears + stats.totalPenalty)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Collected</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-400">{formatINR(stats.totalCollected)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Outstanding</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-rose-400">{formatINR(stats.outstanding)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5">
            <div className="text-[11px] text-slate-400">Collection Efficiency</div>
            <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-sky-400">{stats.efficiencyPct}%</div>
          </div>
        </div>

        <div>
          <div className="mb-2 font-semibold text-slate-200">Breakdown by Tax Type</div>
          <div className="space-y-2">
            {ALL_TAX_TYPES.map((tt) => {
              const row = stats.byTaxType[tt];
              const pct = row.demand > 0 ? Math.round((row.collected / row.demand) * 100) : 0;
              return (
                <div key={tt}>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-300">{TAX_TYPE_LABELS[tt][lang]}</span>
                    <span className="font-mono tabular-nums text-slate-400">{formatINR(row.collected)} / {formatINR(row.demand)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 font-semibold text-slate-200">Mapped Blocks ({wardBlocks.length})</div>
          <div className="space-y-2">
            {wardBlocks.map((b) => {
              const bs = getBlockStats(b, taxScope);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBlock(b.id)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-800 bg-slate-950/60 p-2.5 text-left hover:border-sky-500/60"
                >
                  <div>
                    <div className="font-semibold text-slate-100">{b.code} · {b.name}</div>
                    <div className="text-[11px] text-slate-400">{bs.totalProperties} cells · {CONFIDENCE_LABELS[b.confidence][lang]}</div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sky-400">{bs.efficiencyPct}%</div>
                    <div className="text-[10px] text-rose-400">{formatINR(bs.outstanding)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800 p-3">
        <button
          type="button"
          onClick={() => {
            const csv = generateCsvExport(wardBlocks.flatMap((b) => b.cells), session, taxScope);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ward-${ward.wardNumber}-${ward.name.toLowerCase()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            onExportWard();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Ward CSV</span>
        </button>
      </div>
    </div>
  );
}

export function BlockInspector({
  block,
  session,
  taxFilter,
  colors,
  lang,
  selectedCellIds,
  onClose,
  onSelectCell,
  onUpdateBlock,
  onMergeSelected,
  onSplitCell,
  onOpenActionModal,
  onExportBlock,
}: {
  block: Block;
  session: UserSession;
  taxFilter: TaxType | 'all';
  colors: ColorConfig;
  lang: Language;
  selectedCellIds: string[];
  onClose: () => void;
  onSelectCell: (cell: PropertyCell, additive: boolean) => void;
  onUpdateBlock: (next: Block, auditMsg: string, action?: Block['confidence'] extends string ? 'subdivide' | 'rate_override' | 'edit' : 'edit') => void;
  onMergeSelected: () => void;
  onSplitCell: (cellId: string, axis: 'row' | 'col') => void;
  onOpenActionModal: (type: 'reminder' | 'notice' | 'visit') => void;
  onExportBlock: () => void;
}) {
  const taxScope = effectiveTaxScope(session, taxFilter);
  const stats = getBlockStats(block, taxScope);
  const canEditGeo = canRoleModifyGeometry(session);
  const rateCalc = computeBlockAverageRate(block.cells);
  const [showList, setShowList] = useState(false);
  const [rows, setRows] = useState(block.rows);
  const [cols, setCols] = useState(block.cols);
  const [rot, setRot] = useState(block.rotationDeg);
  const [wMeters, setWMeters] = useState(block.widthMeters);
  const [hMeters, setHMeters] = useState(block.heightMeters);
  const [overrideRate, setOverrideRate] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [avgPlotSqm, setAvgPlotSqm] = useState(140);

  const total = Math.max(1, stats.totalProperties);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between border-b border-slate-800 p-4">
        <div>
          <div className="text-[11px] font-medium text-sky-400">
            {block.code} · {CONFIDENCE_LABELS[block.confidence][lang]} · Surveyed {block.lastSurveyDate}
          </div>
          <h3 className="text-base font-semibold text-white">{block.name}</h3>
          <div className="mt-0.5 text-xs text-slate-400">
            {stats.totalProperties} properties · {stats.households} households · {block.assignedSurveyor}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close panel" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {/* Proportional Payment Breakdown */}
        <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
          <div className="mb-2 flex justify-between font-semibold text-slate-200">
            <span>Payment Status Split</span>
            <span className="font-mono tabular-nums text-sky-400">{stats.efficiencyPct}%</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded border border-slate-700">
            <div style={{ width: `${(stats.paidCount / total) * 100}%`, background: colors.paid }} />
            <div style={{ width: `${(stats.partialCount / total) * 100}%`, background: colors.partial }} />
            <div style={{ width: `${(stats.unpaidCount / total) * 100}%`, background: colors.unpaid }} />
            <div style={{ width: `${(stats.exemptCount / total) * 100}%`, background: colors.exempt }} />
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1 text-[10.5px] font-mono tabular-nums">
            <span className="text-emerald-400">Paid: {stats.paidCount}</span>
            <span className="text-amber-400">Part: {stats.partialCount}</span>
            <span className="text-rose-400">Due: {stats.unpaidCount}</span>
            <span className="text-slate-400">Ex: {stats.exemptCount}</span>
          </div>
        </div>

        {/* Financials */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Demand</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-white">{formatINR(stats.totalDemand + stats.totalArrears + stats.totalPenalty)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Collected</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-emerald-400">{formatINR(stats.totalCollected)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Outstanding</div>
            <div className="font-mono text-xs font-semibold tabular-nums text-rose-400">{formatINR(stats.outstanding)}</div>
          </div>
        </div>

        {/* Average Rate Calculation & Override */}
        <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
          <div className="font-semibold text-slate-200">Block Average Tax Rate</div>
          <div className="mt-1 font-mono text-[11px] text-slate-400">{rateCalc.formula}</div>
          <div className="mt-1 text-slate-200">
            Active Rate: <span className="font-mono font-semibold text-sky-400">₹{block.avgRateSqm}/m²</span>
            {block.rateOverrideReason && (
              <span className="ml-1 text-amber-300">(Override: {block.rateOverrideReason})</span>
            )}
          </div>
          {canEditGeo && (
            <div className="mt-2 space-y-1.5">
              <div className="flex gap-1.5">
                <input
                  type="number"
                  placeholder="Manual ₹/m²"
                  value={overrideRate}
                  onChange={(e) => setOverrideRate(e.target.value)}
                  className="w-28 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                />
                <input
                  type="text"
                  placeholder="Override reason (required)"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                />
              </div>
              <button
                type="button"
                disabled={!overrideRate || !overrideReason.trim()}
                onClick={() => {
                  const val = Math.max(10, Number(overrideRate));
                  onUpdateBlock(
                    { ...block, avgRateSqm: val, rateOverrideReason: overrideReason.trim() },
                    `Overrode block rate to ₹${val}/m² (${overrideReason.trim()}).`,
                    'rate_override'
                  );
                  setOverrideRate('');
                  setOverrideReason('');
                }}
                className="rounded bg-amber-500/90 px-2.5 py-1 text-[11px] font-semibold text-slate-950 disabled:opacity-40"
              >
                Apply Rate Override
              </button>
            </div>
          )}
        </div>

        {/* Geometry & Subdivision Controls */}
        {canEditGeo && (
          <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-semibold text-slate-200">Block Geometry & Subdivision</div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-slate-400">
                Width (m)
                <input type="number" value={wMeters} onChange={(e) => setWMeters(Math.max(20, Number(e.target.value)))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
              <label className="text-[10px] text-slate-400">
                Height (m)
                <input type="number" value={hMeters} onChange={(e) => setHMeters(Math.max(20, Number(e.target.value)))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
              <label className="text-[10px] text-slate-400">
                Rotate (°)
                <input type="number" value={rot} onChange={(e) => setRot(Number(e.target.value))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] text-slate-400">
                Rows
                <input type="number" min={1} max={12} value={rows} onChange={(e) => setRows(Number(e.target.value))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
              <label className="text-[10px] text-slate-400">
                Cols
                <input type="number" min={1} max={12} value={cols} onChange={(e) => setCols(Number(e.target.value))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
              <label className="text-[10px] text-slate-400">
                Avg Plot m²
                <input type="number" min={20} value={avgPlotSqm} onChange={(e) => setAvgPlotSqm(Number(e.target.value))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const est = autoEstimateGrid(wMeters, hMeters, avgPlotSqm);
                  setRows(est.rows);
                  setCols(est.cols);
                }}
                className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
              >
                Auto-estimate Grid
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateBlock(
                    { ...block, widthMeters: wMeters, heightMeters: hMeters, rotationDeg: rot, rows, cols },
                    `Updated geometry (${Math.round(wMeters)}×${Math.round(hMeters)}m, ${rot}°) & ${rows}×${cols} grid.`,
                    'subdivide'
                  )
                }
                className="rounded bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-sky-400"
              >
                Apply Grid & Transform
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-slate-800 pt-2">
              <button
                type="button"
                disabled={selectedCellIds.length < 2}
                onClick={onMergeSelected}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 disabled:opacity-40"
              >
                <Merge className="h-3 w-3" /> Merge ({selectedCellIds.length})
              </button>
              <button
                type="button"
                disabled={selectedCellIds.length !== 1}
                onClick={() => onSplitCell(selectedCellIds[0], 'col')}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 disabled:opacity-40"
              >
                <Split className="h-3 w-3" /> Split V
              </button>
              <button
                type="button"
                disabled={selectedCellIds.length !== 1}
                onClick={() => onSplitCell(selectedCellIds[0], 'row')}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 disabled:opacity-40"
              >
                <Split className="h-3 w-3" /> Split H
              </button>
              <span className="self-center text-[10px] text-slate-500">Shift-click cells to multi-select</span>
            </div>
          </div>
        )}

        {/* Tax Breakdown */}
        <div>
          <div className="mb-1.5 font-semibold text-slate-200">Tax Breakdown</div>
          <div className="space-y-1.5">
            {ALL_TAX_TYPES.map((tt) => (
              <div key={tt} className="flex justify-between rounded bg-slate-950/60 px-2.5 py-1.5">
                <span className="text-slate-300">{TAX_TYPE_LABELS[tt][lang]}</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {formatINR(stats.byTaxType[tt].collected)} / {formatINR(stats.byTaxType[tt].demand)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenActionModal('reminder')}
            className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
          >
            <Bell className="h-3.5 w-3.5 text-amber-400" /> Send reminder
          </button>
          <button
            type="button"
            onClick={() => onOpenActionModal('notice')}
            className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
          >
            <FileText className="h-3.5 w-3.5 text-rose-400" /> Generate notice
          </button>
          <button
            type="button"
            onClick={onExportBlock}
            className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => onOpenActionModal('visit')}
            className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-2 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
          >
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" /> Assign field visit
          </button>
        </div>

        {/* Open details list */}
        <div>
          <button
            type="button"
            onClick={() => setShowList((v) => !v)}
            className="w-full rounded-md bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            {showList ? 'Hide Property List' : `Open details (${block.cells.length} properties)`}
          </button>
          {showList && (
            <div className="mt-2 space-y-1.5">
              {block.cells.map((cell) => {
                const ct = getCellTotals(cell, taxScope);
                return (
                  <button
                    key={cell.id}
                    type="button"
                    onClick={() => onSelectCell(cell, false)}
                    className="flex w-full items-center justify-between rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-left hover:border-sky-500/60"
                  >
                    <div>
                      <div className="font-medium text-slate-100">{maskOwnerIfSensitive(cell, session)}</div>
                      <div className="text-[10.5px] font-mono text-slate-400">{cell.propertyId ?? 'ESTIMATED'} · {CONFIDENCE_LABELS[cell.confidence][lang]}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className={ct.status === 'paid' ? 'text-emerald-400' : ct.status === 'partial' ? 'text-amber-400' : 'text-rose-400'}>
                        {PAYMENT_STATUS_LABELS[ct.status][lang]}
                      </div>
                      <div className="text-[10.5px] text-slate-300">{formatINR(ct.outstanding)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PropertyInspector({
  cell,
  session,
  taxFilter,
  lang,
  onClose,
  onSaveCell,
  onRecordPayment,
  onBackToBlock,
}: {
  cell: PropertyCell;
  session: UserSession;
  taxFilter: TaxType | 'all';
  lang: Language;
  onClose: () => void;
  onSaveCell: (next: PropertyCell, auditMsg: string) => void;
  onRecordPayment: (cell: PropertyCell, taxType: TaxType, amount: number, mode: 'UPI' | 'BHIM' | 'Card') => void;
  onBackToBlock: () => void;
}) {
  const taxScope = effectiveTaxScope(session, taxFilter);
  const totals = getCellTotals(cell, taxScope);
  const canEdit = session.role === 'super_admin' || session.role === 'field_surveyor';
  const [ownerDraft, setOwnerDraft] = useState(cell.ownerName);
  const [propIdDraft, setPropIdDraft] = useState(cell.propertyId ?? '');
  const [waterDraft, setWaterDraft] = useState(cell.waterConsumerNo);
  const [elecDraft, setElecDraft] = useState(cell.electricityConsumerNo);
  const [confDraft, setConfDraft] = useState<ConfidenceLevel>(cell.confidence);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between border-b border-slate-800 p-4">
        <div>
          <button type="button" onClick={onBackToBlock} className="mb-1 text-[11px] font-medium text-sky-400 hover:underline">
            ← Back to Block
          </button>
          <h3 className="flex items-center gap-1.5 text-base font-semibold text-white">
            {cell.propertyType === 'sensitive' && <ShieldAlert className="h-4 w-4 text-pink-400" />}
            <span>{maskOwnerIfSensitive(cell, session)}</span>
          </h3>
          <div className="mt-0.5 text-xs text-slate-400">
            {cell.propertyId ?? 'Unlinked Estimated Parcel'} · {PROPERTY_TYPE_LABELS[cell.propertyType][lang]} · {CONFIDENCE_LABELS[cell.confidence][lang]}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close panel" className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div className="rounded-md border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-slate-300">{cell.address}</div>
          <div className="mt-1 text-[11px] text-slate-400">
            {cell.areaSqm} m² · {cell.households} household(s) · {cell.phoneMasked}
          </div>
          {cell.exemptReason && (
            <div className="mt-2 rounded border border-pink-500/30 bg-pink-950/30 p-2 text-[11px] text-pink-200">
              Exempt / Special Rule: {cell.exemptReason}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Demand</div>
            <div className="font-mono font-semibold tabular-nums text-white">{formatINR(totals.demand)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Paid</div>
            <div className="font-mono font-semibold tabular-nums text-emerald-400">{formatINR(totals.paid)}</div>
          </div>
          <div className="rounded-md border border-slate-800 bg-slate-950/60 p-2">
            <div className="text-[10px] text-slate-400">Outstanding</div>
            <div className="font-mono font-semibold tabular-nums text-rose-400">{formatINR(totals.outstanding)}</div>
          </div>
        </div>

        {/* Per-Tax Account Status */}
        <div>
          <div className="mb-2 font-semibold text-slate-200">Per-Tax Status & Payment</div>
          <div className="space-y-2">
            {cell.taxAccounts
              .filter((a) => taxScope === 'all' || a.taxType === taxScope)
              .map((acc) => {
                const gross = acc.amountDue + acc.arrears + acc.penalty;
                const dueNow = Math.max(0, gross - acc.amountPaid);
                const editable = canRoleEditTax(session, acc.taxType);
                return (
                  <div key={acc.taxType} className="rounded-md border border-slate-800 bg-slate-950/60 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100">{TAX_TYPE_LABELS[acc.taxType][lang]}</span>
                      <span className="font-mono text-[10px] text-slate-400">{acc.consumerNumber}</span>
                    </div>
                    <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums">
                      <span className="text-slate-400">Due: {formatINR(gross)}</span>
                      <span className={dueNow === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {dueNow === 0 ? 'Settled' : `Bal: ${formatINR(dueNow)}`}
                      </span>
                    </div>
                    {acc.arrears > 0 && (
                      <div className="mt-0.5 text-[10px] text-amber-300">
                        Includes arrears {formatINR(acc.arrears)} + penalty {formatINR(acc.penalty)}
                      </div>
                    )}
                    {dueNow > 0 && editable && (
                      <button
                        type="button"
                        onClick={() => onRecordPayment(cell, acc.taxType, dueNow, 'UPI')}
                        className="mt-2 rounded bg-emerald-500 px-2.5 py-1 text-[10.5px] font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        Record Mock UPI Payment ({formatINR(dueNow)})
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>

        {/* Link / Field Verify Editor */}
        {canEdit && (
          <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Field Survey Link & Verify
            </div>
            <input value={propIdDraft} onChange={(e) => setPropIdDraft(e.target.value)} placeholder="Real Property ID (e.g. LMC-AMN-99)" className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
            <input value={ownerDraft} onChange={(e) => setOwnerDraft(e.target.value)} placeholder="Owner Name" className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
            <div className="grid grid-cols-2 gap-1.5">
              <input value={waterDraft} onChange={(e) => setWaterDraft(e.target.value)} placeholder="Jal Sansthan ID" className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
              <input value={elecDraft} onChange={(e) => setElecDraft(e.target.value)} placeholder="LESA / UPPCL ID" className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
            </div>
            <select value={confDraft} onChange={(e) => setConfDraft(e.target.value as ConfidenceLevel)} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white">
              <option value="estimated">Estimated</option>
              <option value="partially_verified">Partially Verified</option>
              <option value="verified">Verified</option>
            </select>
            <button
              type="button"
              onClick={() =>
                onSaveCell(
                  {
                    ...cell,
                    ownerName: ownerDraft.trim() || cell.ownerName,
                    propertyId: propIdDraft.trim() || cell.propertyId,
                    waterConsumerNo: waterDraft.trim() || cell.waterConsumerNo,
                    electricityConsumerNo: elecDraft.trim() || cell.electricityConsumerNo,
                    confidence: confDraft,
                    lastSurveyDate: new Date().toISOString().slice(0, 10),
                  },
                  `Updated & set confidence to ${confDraft} for ${propIdDraft || cell.id}.`
                )
              }
              className="w-full rounded bg-sky-500 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Save Verification (Syncs to Audit Log)
            </button>
          </div>
        )}

        {/* Documents & History */}
        <div>
          <div className="mb-1.5 font-semibold text-slate-200">Attached Documents ({cell.documents.length})</div>
          {cell.documents.length === 0 ? (
            <div className="text-[11px] text-slate-500">No field photos or deeds attached yet.</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {cell.documents.map((doc) => (
                <span key={doc} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10.5px] text-slate-300">
                  {doc}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ActionPreviewModal({
  type,
  block,
  outstandingTotal,
  lang,
  onClose,
  onConfirm,
}: {
  type: 'reminder' | 'notice' | 'visit';
  block: Block;
  outstandingTotal: number;
  lang: Language;
  onClose: () => void;
  onConfirm: (msg: string) => void;
}) {
  const [channel, setChannel] = useState<'WhatsApp' | 'SMS' | 'Email'>('WhatsApp');
  const [msgLang, setMsgLang] = useState<Language>(lang);
  const template =
    type === 'reminder'
      ? msgLang === 'hi'
        ? `नमस्ते, लखनऊ नगर निगम (करसेतु): ब्लॉक ${block.code} (${block.name}) में कुल बकाया ${formatINR(outstandingTotal)} है। कृपया UPI/BHIM द्वारा समय पर भुगतान करें।`
        : `Dear Citizen, Lucknow Municipal Corporation (KarSetu): Your parcel in Block ${block.code} (${block.name}) has pending municipal dues (block total ${formatINR(outstandingTotal)}). Please pay via UPI/BHIM before the due date.`
      : type === 'notice'
        ? `DEMAND NOTICE — LMC Section 504 · Block ${block.code} (${block.name}) · Outstanding: ${formatINR(outstandingTotal)} · Reply within 15 days.`
        : `Assign Field Surveyor ${block.assignedSurveyor} to verify unlinked estimated cells inside ${block.code} (${block.name}).`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            {type === 'reminder' ? 'Send Citizen Reminder' : type === 'notice' ? 'Generate Statutory Demand Notice' : 'Assign Field Survey Visit'}
          </h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        {type === 'reminder' && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex gap-1">
              {(['WhatsApp', 'SMS', 'Email'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setChannel(c)}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${channel === c ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
              {(['en', 'hi'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setMsgLang(l)}
                  className={`rounded px-2 py-1 text-[11px] font-semibold ${msgLang === l ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        )}
        <textarea
          readOnly
          value={template}
          rows={5}
          className="mt-3 w-full rounded-md border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:text-white">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(type === 'reminder' ? `Queued ${channel} (${msgLang.toUpperCase()}) reminder for ${block.code}.` : template);
              onClose();
            }}
            className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            {type === 'reminder' ? `Dispatch via ${channel}` : 'Confirm & Log'}
          </button>
        </div>
      </div>
    </div>
  );
}
