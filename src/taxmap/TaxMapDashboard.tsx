import { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Filter,
  Palette,
  PenTool,
  RotateCcw,
  Search,
  Globe,
  X,
} from 'lucide-react';
import {
  AnalyticsView,
  AuditLogView,
  BulkImportView,
  PropertiesDirectoryView,
  SpecsAndApiView,
} from './DashboardViews';
import {
  ActionPreviewModal,
  BlockInspector,
  PropertyInspector,
  WardInspector,
} from './InspectorPanels';
import { TaxMapCanvas, type DraftBlockSpec } from './MapAbstraction';
import {
  PAYMENT_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  ROLE_LABELS,
  t,
  TAX_TYPE_LABELS,
} from './i18n';
import {
  DEFAULT_COLORS,
  INITIAL_AUDIT_LOG,
  INITIAL_BLOCKS,
  INITIAL_WARDS,
  LUCKNOW_CENTER,
  ROLE_SESSIONS,
} from './seedData';
import {
  ALL_PROPERTY_TYPES,
  ALL_TAX_TYPES,
  autoEstimateGrid,
  canRoleModifyGeometry,
  canRoleViewWard,
  effectiveTaxScope,
  filterCells,
  generateCsvExport,
  getBlockStats,
  mergeCells,
  recalculateBlockPolygons,
  splitCell,
  subdivideBlock,
} from './taxEngine';
import type {
  AuditEntry,
  Block,
  ColorConfig,
  DashboardTab,
  FilterState,
  Language,
  LatLng,
  MapProviderId,
  PropertyCell,
  TaxType,
  UserRole,
  ViewMode,
  Ward,
} from './types';

const LS_KEY = 'karsetu_lucknow_state_v1';

const DEFAULT_FILTERS: FilterState = {
  search: '',
  wardId: 'all',
  taxType: 'all',
  propertyType: 'all',
  paymentStatus: 'all',
  minDue: 0,
  maxDue: 50000000,
  financialYear: '2025-26',
  overdueDays: 0,
};

function loadSavedState(): {
  wards?: Ward[];
  blocks?: Block[];
  auditLog?: AuditEntry[];
  colors?: ColorConfig;
} {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function TaxMapDashboard() {
  const saved = useMemo(() => loadSavedState(), []);
  const [wards, setWards] = useState<Ward[]>(saved.wards ?? INITIAL_WARDS);
  const [blocks, setBlocks] = useState<Block[]>(saved.blocks ?? INITIAL_BLOCKS);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(saved.auditLog ?? INITIAL_AUDIT_LOG);
  const [colors, setColors] = useState<ColorConfig>(saved.colors ?? DEFAULT_COLORS);

  const [tab, setTab] = useState<DashboardTab>('map');
  const [lang, setLang] = useState<Language>('en');
  const [role, setRole] = useState<UserRole>('super_admin');
  const [provider, setProvider] = useState<MapProviderId>('google');
  const [viewMode, setViewMode] = useState<ViewMode>('payment');
  const [heatmapOn, setHeatmapOn] = useState(false);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(true);
  const [showColorSettings, setShowColorSettings] = useState(false);

  const [selectedWardId, setSelectedWardId] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedCellIds, setSelectedCellIds] = useState<string[]>([]);
  const [mapZoom, setMapZoom] = useState(13);
  const [focusTarget, setFocusTarget] = useState<{ center: LatLng; zoom: number; nonce: number } | null>(null);

  const [drawMode, setDrawMode] = useState(false);
  const [draftBlock, setDraftBlock] = useState<DraftBlockSpec | null>(null);
  const [draftName, setDraftName] = useState('New Aminabad Infill Block');
  const [draftRate, setDraftRate] = useState(130);
  const [draftAvgPlot, setDraftAvgPlot] = useState(140);

  const [actionModal, setActionModal] = useState<'reminder' | 'notice' | 'visit' | null>(null);
  const [toast, setToast] = useState<string>('');

  const session = ROLE_SESSIONS[role];
  const taxScope = effectiveTaxScope(session, filters.taxType);

  useEffect(() => {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({ wards, blocks, auditLog: auditLog.slice(0, 120), colors })
      );
    } catch {
      // ignore quota errors
    }
  }, [wards, blocks, auditLog, colors]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  const logAudit = (action: AuditEntry['action'], target: string, detail: string) => {
    const entry: AuditEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actor: session.name,
      role: session.role,
      action,
      target,
      detail,
    };
    setAuditLog((prev) => [entry, ...prev]);
  };

  const visibleWards = useMemo(() => wards.filter((w) => canRoleViewWard(session, w.id)), [wards, session]);
  const filteredCells = useMemo(() => filterCells(blocks, filters, session), [blocks, filters, session]);

  const selectedWard = useMemo(() => wards.find((w) => w.id === selectedWardId) ?? null, [wards, selectedWardId]);
  const selectedBlock = useMemo(() => blocks.find((b) => b.id === selectedBlockId) ?? null, [blocks, selectedBlockId]);
  const activeCell = useMemo(() => {
    if (selectedCellIds.length !== 1) return null;
    for (const b of blocks) {
      const found = b.cells.find((c) => c.id === selectedCellIds[0]);
      if (found) return found;
    }
    return null;
  }, [blocks, selectedCellIds]);

  const zoomTierLabel = mapZoom >= 17 ? 'Property' : mapZoom >= 15 ? 'Block' : mapZoom >= 13 ? 'Ward' : 'City';

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setSelectedWardId(null);
    setSelectedBlockId(null);
    setSelectedCellIds([]);
    if (nextRole !== 'super_admin' && nextRole !== 'field_surveyor') {
      setDrawMode(false);
      setDraftBlock(null);
    }
    const nextSession = ROLE_SESSIONS[nextRole];
    setAuditLog((prev) => [
      {
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        actor: nextSession.name,
        role: nextRole,
        action: 'login',
        target: 'Role Session Switch',
        detail: `Switched workspace RBAC profile to ${nextSession.title}.`,
      },
      ...prev,
    ]);
    notify(`Active role: ${ROLE_LABELS[nextRole][lang]}`);
  };

  const handleSelectWard = (wardId: string) => {
    const w = wards.find((item) => item.id === wardId);
    setSelectedWardId(wardId);
    setSelectedBlockId(null);
    setSelectedCellIds([]);
    if (w) {
      setFocusTarget({ center: w.center, zoom: 15, nonce: Date.now() });
      logAudit('view', `Ward ${w.wardNumber} ${w.name}`, 'Opened ward tax summary card.');
    }
  };

  const handleSelectBlock = (blockId: string) => {
    const b = blocks.find((item) => item.id === blockId);
    setSelectedBlockId(blockId);
    setSelectedWardId(null);
    setSelectedCellIds([]);
    if (b) {
      setFocusTarget({ center: b.center, zoom: 17, nonce: Date.now() });
      logAudit('view', `${b.code} ${b.name}`, 'Opened block proportional breakdown inspector.');
    }
  };

  const handleSelectCell = (cell: PropertyCell, additive: boolean) => {
    setSelectedBlockId(cell.blockId);
    setSelectedWardId(null);
    if (additive) {
      setSelectedCellIds((prev) =>
        prev.includes(cell.id) ? prev.filter((id) => id !== cell.id) : [...prev, cell.id]
      );
    } else {
      setSelectedCellIds([cell.id]);
      logAudit('view', cell.propertyId ?? cell.id, 'Viewed property-level tax record.');
    }
  };

  const handleStartDraw = () => {
    if (!canRoleModifyGeometry(session)) {
      notify('Only Super Admin or Field Surveyor can draw blocks.');
      return;
    }
    const next = !drawMode;
    setDrawMode(next);
    setTab('map');
    if (next && !draftBlock) {
      const targetWard = visibleWards[0] ?? wards[0];
      setDraftBlock({
        center: targetWard ? { lat: targetWard.center.lat + 0.001, lng: targetWard.center.lng - 0.001 } : LUCKNOW_CENTER,
        widthMeters: 120,
        heightMeters: 70,
        rotationDeg: 0,
        rows: 2,
        cols: 3,
        wardId: targetWard?.id ?? 'w-aminabad',
      });
    } else if (!next) {
      setDraftBlock(null);
    }
  };

  const handleCreateDraftBlock = () => {
    if (!draftBlock) return;
    const codeSuffix = String(blocks.length + 1).padStart(2, '0');
    const wardObj = wards.find((w) => w.id === draftBlock.wardId);
    const prefix = (wardObj?.name ?? 'BLK').slice(0, 3).toUpperCase();
    const newBlock = subdivideBlock(
      {
        id: `blk-custom-${Date.now().toString(36)}`,
        wardId: draftBlock.wardId,
        name: draftName.trim() || `Dense Block ${codeSuffix}`,
        code: `${prefix}-D${codeSuffix}`,
        center: draftBlock.center,
        widthMeters: draftBlock.widthMeters,
        heightMeters: draftBlock.heightMeters,
        rotationDeg: draftBlock.rotationDeg,
        avgRateSqm: Math.max(10, draftRate),
        autoCalculatedRate: Math.max(10, draftRate),
        sampledCount: 0,
        confidence: 'estimated',
        lastSurveyDate: new Date().toISOString().slice(0, 10),
        assignedSurveyor: session.name,
        isUnmappedDenseArea: true,
      },
      draftBlock.rows,
      draftBlock.cols
    );
    setBlocks((prev) => [...prev, newBlock]);
    setDrawMode(false);
    setDraftBlock(null);
    setSelectedBlockId(newBlock.id);
    setFocusTarget({ center: newBlock.center, zoom: 17, nonce: Date.now() });
    logAudit('create_block', newBlock.code, `Created ${draftBlock.rows}×${draftBlock.cols} estimated block at ₹${draftRate}/m².`);
    notify(`Created block ${newBlock.code} with ${newBlock.cells.length} estimated cells.`);
  };

  const handleUpdateBlock = (
    next: Block,
    auditMsg: string,
    action: 'subdivide' | 'rate_override' | 'edit' = 'edit'
  ) => {
    const resized =
      action === 'subdivide'
        ? subdivideBlock(
            {
              id: next.id,
              wardId: next.wardId,
              name: next.name,
              code: next.code,
              center: next.center,
              widthMeters: next.widthMeters,
              heightMeters: next.heightMeters,
              rotationDeg: next.rotationDeg,
              avgRateSqm: next.avgRateSqm,
              autoCalculatedRate: next.autoCalculatedRate,
              rateOverrideReason: next.rateOverrideReason,
              sampledCount: next.sampledCount,
              confidence: next.confidence,
              lastSurveyDate: next.lastSurveyDate,
              assignedSurveyor: next.assignedSurveyor,
              isUnmappedDenseArea: next.isUnmappedDenseArea,
            },
            next.rows,
            next.cols,
            next.cells
          )
        : recalculateBlockPolygons(next);
    setBlocks((prev) => prev.map((b) => (b.id === resized.id ? resized : b)));
    logAudit(action, resized.code, auditMsg);
    notify(auditMsg);
  };

  const handleSaveCell = (updated: PropertyCell, auditMsg: string) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== updated.blockId) return b;
        const nextCells = b.cells.map((c) => (c.id === updated.id ? updated : c));
        const verifiedRatio = nextCells.filter((c) => c.confidence === 'verified').length / Math.max(1, nextCells.length);
        return {
          ...b,
          cells: nextCells,
          confidence: verifiedRatio >= 0.7 ? 'verified' : verifiedRatio >= 0.25 ? 'partially_verified' : 'estimated',
        };
      })
    );
    logAudit('edit', updated.propertyId ?? updated.id, auditMsg);
    notify('Property saved & logged.');
  };

  const handleRecordPayment = (cell: PropertyCell, taxType: TaxType, amount: number, mode: 'UPI' | 'BHIM' | 'Card') => {
    const today = new Date().toISOString().slice(0, 10);
    const updated: PropertyCell = {
      ...cell,
      taxAccounts: cell.taxAccounts.map((acc) => {
        if (acc.taxType !== taxType) return acc;
        return {
          ...acc,
          amountPaid: acc.amountPaid + amount,
          lastPaymentDate: today,
          paymentHistory: [
            {
              id: `pay-${Date.now()}`,
              date: today,
              amount,
              mode,
              receiptNo: `LMC/26/${Date.now().toString().slice(-5)}`,
              taxType,
            },
            ...acc.paymentHistory,
          ],
        };
      }),
    };
    handleSaveCell(updated, `Recorded mock ${mode} payment of ₹${amount.toLocaleString('en-IN')} (${taxType}).`);
  };

  const handleMergeSelected = () => {
    if (!selectedBlock || selectedCellIds.length < 2) return;
    const merged = mergeCells(selectedBlock, selectedCellIds);
    setBlocks((prev) => prev.map((b) => (b.id === merged.id ? merged : b)));
    setSelectedCellIds([]);
    logAudit('merge', selectedBlock.code, `Merged ${selectedCellIds.length} cells inside ${selectedBlock.code}.`);
    notify(`Merged ${selectedCellIds.length} cells.`);
  };

  const handleSplitCell = (cellId: string, axis: 'row' | 'col') => {
    if (!selectedBlock) return;
    const splitted = splitCell(selectedBlock, cellId, axis);
    setBlocks((prev) => prev.map((b) => (b.id === splitted.id ? splitted : b)));
    setSelectedCellIds([]);
    logAudit('split', selectedBlock.code, `Split cell ${cellId} along ${axis} axis.`);
    notify(`Cell split (${axis === 'col' ? 'vertical' : 'horizontal'}).`);
  };

  const navTabs: { id: DashboardTab; label: string }[] = [
    { id: 'map', label: t('tabMap', lang) },
    { id: 'dashboard', label: t('tabDashboard', lang) },
    { id: 'properties', label: t('tabProperties', lang) },
    { id: 'import', label: t('tabImport', lang) },
    { id: 'audit', label: t('tabAudit', lang) },
    { id: 'specs', label: t('tabSpecs', lang) },
  ];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0A101D] text-slate-100">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-4 overflow-x-auto border-b border-slate-800 bg-[#080E1A] px-4 py-2.5">
        <div className="flex items-center gap-3 shrink-0">
          <img
            src="/assets/karsetu_logo.jpg"
            alt="KarSetu emblem"
            className="h-7 w-7 rounded-md object-cover"
          />
          <span className="whitespace-nowrap text-sm font-bold tracking-tight text-white">
            {t('appName', lang)}
          </span>
        </div>

        <nav className="flex items-center gap-1 shrink-0" aria-label="KarSetu workspace sections">
          {navTabs.map((nt) => (
            <button
              key={nt.id}
              type="button"
              onClick={() => setTab(nt.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === nt.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              {nt.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Switch RBAC role"
            value={role}
            onChange={(e) => handleRoleChange(e.target.value as UserRole)}
            className="max-w-[190px] truncate rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-medium text-slate-200"
          >
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
              <option key={rk} value={rk}>
                {ROLE_LABELS[rk][lang]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            <span>{lang === 'en' ? 'हिन्दी' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={handleStartDraw}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              drawMode
                ? 'bg-amber-400 text-slate-950'
                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>{drawMode ? t('cancelDraw', lang) : t('drawBlock', lang)}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      {tab === 'map' ? (
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Collapsible Left Filter & Layer Rail */}
          {showFilters && (
            <aside className="flex w-72 shrink-0 flex-col border-r border-slate-800 bg-[#0B1324]">
              <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Filter className="h-3.5 w-3.5 text-sky-400" />
                  <span>Layers & Filters</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters(false)}
                  aria-label="Hide sidebar"
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 text-xs">
                {/* Search */}
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={filters.search}
                    onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                    placeholder={t('searchPlaceholder', lang)}
                    className="w-full rounded-md border border-slate-700 bg-slate-950 py-1.5 pr-2.5 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                {/* Map Provider Abstraction Switch */}
                <div>
                  <div className="mb-1 text-[10.5px] font-medium text-slate-400">Map Provider (Swappable)</div>
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-800 bg-slate-950 p-0.5">
                    {([['google', 'Google'], ['mapbox', 'Mapbox'], ['osm', 'OSM']] as [MapProviderId, string][]).map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setProvider(id)}
                        className={`rounded py-1 text-[10.5px] font-semibold ${provider === id ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'}`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Coding View Mode */}
                <div>
                  <div className="mb-1 text-[10.5px] font-medium text-slate-400">Colour Coding Layer</div>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['payment', t('paymentView', lang)],
                      ['property_type', t('propertyView', lang)],
                      ['tax_type', t('taxView', lang)],
                      ['combined', t('combinedView', lang)],
                    ] as [ViewMode, string][]).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setViewMode(m)}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                          viewMode === m
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHeatmapOn((v) => !v)}
                      className={`flex flex-1 items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-medium ${
                        heatmapOn ? 'border-rose-400/70 bg-rose-500/20 text-rose-100' : 'border-slate-800 bg-slate-950 text-slate-400'
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5" /> {t('heatmap', lang)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowColorSettings((v) => !v)}
                      className="flex items-center justify-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white"
                    >
                      <Palette className="h-3.5 w-3.5" /> {t('settings', lang)}
                    </button>
                  </div>
                </div>

                {showColorSettings && (
                  <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-[10.5px] font-semibold text-slate-200">Customize Colours</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(['paid', 'partial', 'unpaid', 'exempt'] as const).map((k) => (
                        <label key={k} className="flex items-center justify-between text-[10.5px] text-slate-300">
                          <span className="capitalize">{k}</span>
                          <input
                            type="color"
                            value={colors[k]}
                            onChange={(e) => setColors((c) => ({ ...c, [k]: e.target.value }))}
                            className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
                          />
                        </label>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 pt-1 text-[10.5px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={colors.patternsEnabled}
                        onChange={(e) => setColors((c) => ({ ...c, patternsEnabled: e.target.checked }))}
                      />
                      <span>Color-blind texture patterns</span>
                    </label>
                  </div>
                )}

                {/* Filters */}
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <label className="block">
                    <span className="text-[10.5px] text-slate-400">Ward</span>
                    <select
                      value={filters.wardId}
                      onChange={(e) => {
                        const v = e.target.value;
                        setFilters((f) => ({ ...f, wardId: v }));
                        if (v !== 'all') handleSelectWard(v);
                        else setFocusTarget({ center: LUCKNOW_CENTER, zoom: 13, nonce: Date.now() });
                      }}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="all">{t('allWards', lang)} ({visibleWards.length})</option>
                      {visibleWards.map((w) => (
                        <option key={w.id} value={w.id}>
                          W{w.wardNumber} · {lang === 'hi' ? w.nameHi : w.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10.5px] text-slate-400">
                      Tax Department {session.role === 'dept_officer' ? '(Locked by RBAC)' : ''}
                    </span>
                    <select
                      disabled={session.role === 'dept_officer'}
                      value={taxScope}
                      onChange={(e) => setFilters((f) => ({ ...f, taxType: e.target.value as TaxType | 'all' }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 disabled:opacity-60"
                    >
                      <option value="all">{t('allTaxes', lang)}</option>
                      {ALL_TAX_TYPES.map((tt) => (
                        <option key={tt} value={tt}>{TAX_TYPE_LABELS[tt][lang]}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10.5px] text-slate-400">Property Type</span>
                    <select
                      value={filters.propertyType}
                      onChange={(e) => setFilters((f) => ({ ...f, propertyType: e.target.value as FilterState['propertyType'] }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="all">{t('allTypes', lang)}</option>
                      <option value="special_exempt">Special / Exempt / Sensitive</option>
                      {ALL_PROPERTY_TYPES.map((pt) => (
                        <option key={pt} value={pt}>{PROPERTY_TYPE_LABELS[pt][lang]}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10.5px] text-slate-400">Payment Status</span>
                    <select
                      value={filters.paymentStatus}
                      onChange={(e) => setFilters((f) => ({ ...f, paymentStatus: e.target.value as FilterState['paymentStatus'] }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    >
                      <option value="all">{t('allStatus', lang)}</option>
                      {(['paid', 'partial', 'unpaid', 'exempt'] as const).map((ps) => (
                        <option key={ps} value={ps}>{PAYMENT_STATUS_LABELS[ps][lang]}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10.5px] text-slate-400">Defaulters older than (days)</span>
                    <input
                      type="number"
                      min={0}
                      value={filters.overdueDays}
                      onChange={(e) => setFilters((f) => ({ ...f, overdueDays: Math.max(0, Number(e.target.value)) }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_FILTERS)}
                    className="flex w-full items-center justify-center gap-1 rounded border border-slate-700 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" /> {t('resetFilters', lang)}
                  </button>
                </div>

                {/* Quick Ward Jump */}
                <div className="border-t border-slate-800 pt-3">
                  <div className="mb-1.5 text-[10.5px] font-medium text-slate-400">Quick Ward Jump</div>
                  <div className="flex flex-wrap gap-1">
                    {visibleWards.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => handleSelectWard(w.id)}
                        className={`rounded border px-2 py-1 text-[10.5px] ${
                          selectedWardId === w.id
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {lang === 'hi' ? w.nameHi : w.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </aside>
          )}

          {/* Main Interactive Map Stage */}
          <div className="relative min-w-0 flex-1">
            {!showFilters && (
              <button
                type="button"
                onClick={() => setShowFilters(true)}
                className="absolute top-14 left-3 z-20 flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-950/92 px-2.5 py-1.5 text-xs font-medium text-slate-100 shadow-lg"
              >
                <Filter className="h-3.5 w-3.5 text-sky-400" /> Filters
              </button>
            )}

            <TaxMapCanvas
              provider={provider}
              wards={wards}
              blocks={blocks}
              filters={filters}
              session={session}
              viewMode={viewMode}
              heatmapOn={heatmapOn}
              colors={colors}
              lang={lang}
              selectedWardId={selectedWardId}
              selectedBlockId={selectedBlockId}
              selectedCellIds={selectedCellIds}
              drawMode={drawMode}
              draftBlock={draftBlock}
              focusTarget={focusTarget}
              onSelectWard={handleSelectWard}
              onSelectBlock={handleSelectBlock}
              onSelectCell={handleSelectCell}
              onMapClickInDraw={(pos) => {
                setDraftBlock((prev) =>
                  prev ? { ...prev, center: pos } : { center: pos, widthMeters: 120, heightMeters: 70, rotationDeg: 0, rows: 2, cols: 3, wardId: visibleWards[0]?.id ?? 'w-aminabad' }
                );
              }}
              onZoomChange={setMapZoom}
            />

            {/* Zoom Level Indicator */}
            <div className="pointer-events-none absolute top-3 right-3 z-20 rounded-md border border-slate-700/80 bg-slate-950/88 px-2.5 py-1 text-[11px] font-medium text-slate-200">
              View: <span className="font-semibold text-sky-400">{zoomTierLabel}</span> · {filteredCells.length} parcels
            </div>

            {/* Active Draw Block Toolbar */}
            {drawMode && draftBlock && (
              <div className="absolute top-12 left-1/2 z-30 w-[min(94%,640px)] -translate-x-1/2 rounded-xl border border-sky-500/50 bg-slate-950/95 p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-sky-300">
                    Click anywhere on the map to position the rectangular block
                  </span>
                  <span className="text-[10.5px] text-slate-400">
                    Auto-creates estimated cells
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10.5px] sm:grid-cols-6">
                  <label className="col-span-2 text-slate-400">
                    Block Name
                    <input value={draftName} onChange={(e) => setDraftName(e.target.value)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
                  </label>
                  <label className="text-slate-400">
                    W (m)
                    <input type="number" min={30} max={400} value={draftBlock.widthMeters} onChange={(e) => setDraftBlock({ ...draftBlock, widthMeters: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
                  </label>
                  <label className="text-slate-400">
                    H (m)
                    <input type="number" min={30} max={300} value={draftBlock.heightMeters} onChange={(e) => setDraftBlock({ ...draftBlock, heightMeters: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
                  </label>
                  <label className="text-slate-400">
                    Rot (°)
                    <input type="number" min={-90} max={90} value={draftBlock.rotationDeg} onChange={(e) => setDraftBlock({ ...draftBlock, rotationDeg: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
                  </label>
                  <label className="text-slate-400">
                    ₹/m²
                    <input type="number" min={20} value={draftRate} onChange={(e) => setDraftRate(Number(e.target.value))} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white" />
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-slate-300">
                      Rows
                      <input type="number" min={1} max={12} value={draftBlock.rows} onChange={(e) => setDraftBlock({ ...draftBlock, rows: Number(e.target.value) })} className="w-12 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-white" />
                    </label>
                    <label className="flex items-center gap-1 text-slate-300">
                      Cols
                      <input type="number" min={1} max={12} value={draftBlock.cols} onChange={(e) => setDraftBlock({ ...draftBlock, cols: Number(e.target.value) })} className="w-12 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-white" />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const est = autoEstimateGrid(draftBlock.widthMeters, draftBlock.heightMeters, draftAvgPlot);
                        setDraftBlock({ ...draftBlock, rows: est.rows, cols: est.cols });
                        setDraftAvgPlot(draftAvgPlot);
                      }}
                      className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
                    >
                      Auto-estimate ({draftAvgPlot} m²)
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => { setDrawMode(false); setDraftBlock(null); }} className="rounded border border-slate-700 px-2.5 py-1 text-slate-300">
                      Cancel
                    </button>
                    <button type="button" onClick={handleCreateDraftBlock} className="rounded bg-emerald-500 px-3 py-1 font-semibold text-slate-950 hover:bg-emerald-400">
                      Create Block ({draftBlock.rows * draftBlock.cols} cells)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Always-Visible Accessible Legend */}
            <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-slate-700/80 bg-slate-950/92 px-3 py-2 text-[10.5px] text-slate-200 shadow-lg">
              <span className="font-semibold text-slate-400">{t('legend', lang)}:</span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ background: colors.paid }} />
                Paid
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{
                    background: colors.patternsEnabled
                      ? `radial-gradient(circle, rgba(255,255,255,0.6) 1px, ${colors.partial} 1.5px)`
                      : colors.partial,
                    backgroundSize: '5px 5px',
                  }}
                />
                Partial
              </span>
              <span className="flex items-center gap-1">
                <span
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{
                    background: colors.patternsEnabled
                      ? `repeating-linear-gradient(45deg, ${colors.unpaid}, ${colors.unpaid} 2px, rgba(255,255,255,0.45) 2px, rgba(255,255,255,0.45) 3.5px)`
                      : colors.unpaid,
                  }}
                />
                Unpaid
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-sm" style={{ background: colors.exempt }} />
                Exempt
              </span>
              <span className="text-slate-600">|</span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colors.commercial }} />
                Commercial
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colors.sensitive }} />
                Sensitive
              </span>
            </div>
          </div>

          {/* Right Slide-Over Inspector */}
          {(selectedWard || selectedBlock || activeCell) && (
            <aside className="w-80 shrink-0 border-l border-slate-800 bg-[#0B1324] lg:w-96">
              {activeCell ? (
                <PropertyInspector
                  cell={activeCell}
                  session={session}
                  taxFilter={filters.taxType}
                  lang={lang}
                  onClose={() => setSelectedCellIds([])}
                  onSaveCell={handleSaveCell}
                  onRecordPayment={handleRecordPayment}
                  onBackToBlock={() => setSelectedCellIds([])}
                />
              ) : selectedBlock ? (
                <BlockInspector
                  block={selectedBlock}
                  session={session}
                  taxFilter={filters.taxType}
                  colors={colors}
                  lang={lang}
                  selectedCellIds={selectedCellIds}
                  onClose={() => setSelectedBlockId(null)}
                  onSelectCell={handleSelectCell}
                  onUpdateBlock={handleUpdateBlock}
                  onMergeSelected={handleMergeSelected}
                  onSplitCell={handleSplitCell}
                  onOpenActionModal={(type) => setActionModal(type)}
                  onExportBlock={() => {
                    const csv = generateCsvExport(selectedBlock.cells, session, taxScope);
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `block-${selectedBlock.code}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    logAudit('export', selectedBlock.code, 'Exported block tax ledger as CSV.');
                    notify(`Exported block-${selectedBlock.code}.csv`);
                  }}
                />
              ) : selectedWard ? (
                <WardInspector
                  ward={selectedWard}
                  blocks={blocks}
                  session={session}
                  taxFilter={filters.taxType}
                  lang={lang}
                  onClose={() => setSelectedWardId(null)}
                  onSelectBlock={handleSelectBlock}
                  onExportWard={() => {
                    logAudit('export', `Ward ${selectedWard.wardNumber}`, 'Exported ward tax CSV.');
                    notify(`Exported Ward ${selectedWard.wardNumber} CSV.`);
                  }}
                />
              ) : null}
            </aside>
          )}
        </div>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto bg-[#0A101D]">
          {tab === 'dashboard' && (
            <AnalyticsView
              wards={wards}
              blocks={blocks}
              filteredCells={filteredCells}
              filters={filters}
              session={session}
              lang={lang}
              onJumpWard={(wid) => {
                setTab('map');
                handleSelectWard(wid);
              }}
              onInspectCell={(cell) => {
                setTab('map');
                handleSelectCell(cell, false);
              }}
            />
          )}
          {tab === 'properties' && (
            <PropertiesDirectoryView
              cells={filteredCells}
              session={session}
              filters={filters}
              lang={lang}
              onInspectCell={(cell) => {
                setTab('map');
                handleSelectCell(cell, false);
              }}
              onExportCsv={() => {
                logAudit('export', 'Properties Directory', `Exported ${filteredCells.length} filtered properties.`);
                notify('Exported filtered CSV.');
              }}
            />
          )}
          {tab === 'import' && (
            <BulkImportView
              onImportWards={(newWards) => {
                setWards((prev) => [...prev, ...newWards]);
                if (newWards[0]) {
                  setFocusTarget({ center: newWards[0].center, zoom: 13, nonce: Date.now() });
                }
              }}
              onLogImport={(detail) => {
                logAudit('import', 'Bulk Upload', detail);
                notify(detail);
              }}
            />
          )}
          {tab === 'audit' && <AuditLogView entries={auditLog} lang={lang} />}
          {tab === 'specs' && <SpecsAndApiView />}
        </main>
      )}

      {/* Action Preview Modal (Reminder / Notice / Field Visit) */}
      {actionModal && selectedBlock && (
        <ActionPreviewModal
          type={actionModal}
          block={selectedBlock}
          outstandingTotal={getBlockStats(selectedBlock, taxScope).outstanding}
          lang={lang}
          onClose={() => setActionModal(null)}
          onConfirm={(msg) => {
            logAudit(actionModal === 'visit' ? 'edit' : actionModal, selectedBlock.code, msg);
            notify(msg);
          }}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-lg border border-sky-500/40 bg-slate-950 px-4 py-2.5 text-xs font-medium text-slate-100 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
