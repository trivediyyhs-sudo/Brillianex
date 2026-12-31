import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import { Eye, Layers, MapPin, ShieldAlert, Plus, Minus, Compass } from 'lucide-react';
import { LUCKNOW_CENTER } from './seedData';
import {
  canRoleViewWard,
  effectiveTaxScope,
  getBlockOutline,
  getBlockStats,
  getCellTotals,
  getWardStats,
} from './taxEngine';
import type {
  Block,
  ColorConfig,
  FilterState,
  Language,
  LatLng,
  MapProviderId,
  PropertyCell,
  PropertyType,
  TaxType,
  UserSession,
  ViewMode,
  Ward,
} from './types';

export interface DraftBlockSpec {
  center: LatLng;
  widthMeters: number;
  heightMeters: number;
  rotationDeg: number;
  rows: number;
  cols: number;
  wardId: string;
}

export interface TaxMapCanvasProps {
  provider: MapProviderId;
  wards: Ward[];
  blocks: Block[];
  filters: FilterState;
  session: UserSession;
  viewMode: ViewMode;
  heatmapOn: boolean;
  colors: ColorConfig;
  lang: Language;
  selectedWardId: string | null;
  selectedBlockId: string | null;
  selectedCellIds: string[];
  drawMode: boolean;
  draftBlock: DraftBlockSpec | null;
  focusTarget: { center: LatLng; zoom: number; nonce: number } | null;
  onSelectWard: (wardId: string) => void;
  onSelectBlock: (blockId: string) => void;
  onSelectCell: (cell: PropertyCell, additive: boolean) => void;
  onMapClickInDraw: (pos: LatLng) => void;
  onZoomChange?: (zoom: number) => void;
}

function efficiencyColor(pct: number, colors: ColorConfig): string {
  if (pct >= 75) return colors.paid;
  if (pct >= 45) return colors.partial;
  return colors.unpaid;
}

function propertyTypeColor(pt: PropertyType, colors: ColorConfig): string {
  return colors[pt] ?? colors.residential;
}

function paymentColor(status: string, colors: ColorConfig): string {
  if (status === 'paid') return colors.paid;
  if (status === 'partial') return colors.partial;
  if (status === 'exempt') return colors.exempt;
  return colors.unpaid;
}

function computeCellVisual(
  cell: PropertyCell,
  viewMode: ViewMode,
  taxScope: TaxType | 'all',
  colors: ColorConfig
): { fill: string; stroke: string; fillOpacity: number; strokeWeight: number } {
  const totals = getCellTotals(cell, taxScope);
  const payFill = paymentColor(totals.status, colors);
  const typeColor = propertyTypeColor(cell.propertyType, colors);

  if (viewMode === 'property_type') {
    return { fill: typeColor, stroke: '#0f172a', fillOpacity: 0.62, strokeWeight: 1.5 };
  }
  if (viewMode === 'tax_type') {
    const gross = totals.demand + totals.arrears + totals.penalty;
    const unpaidRatio = gross > 0 ? totals.outstanding / gross : 0;
    const fill =
      totals.status === 'exempt'
        ? colors.exempt
        : unpaidRatio > 0.6
          ? colors.unpaid
          : unpaidRatio > 0.1
            ? colors.partial
            : colors.paid;
    return { fill, stroke: '#0f172a', fillOpacity: 0.35 + unpaidRatio * 0.45, strokeWeight: 1.5 };
  }
  if (viewMode === 'combined') {
    return { fill: payFill, stroke: typeColor, fillOpacity: 0.58, strokeWeight: 2.8 };
  }
  return { fill: payFill, stroke: '#0f172a', fillOpacity: 0.62, strokeWeight: 1.4 };
}

/** Proportional SVG block badge with color-blind pattern fallback. */
function BlockStatusBadge({
  block,
  taxScope,
  colors,
  selected,
  onClick,
}: {
  block: Block;
  taxScope: TaxType | 'all';
  colors: ColorConfig;
  selected: boolean;
  onClick: () => void;
}) {
  const stats = getBlockStats(block, taxScope);
  const total = Math.max(1, stats.totalProperties);
  const hasSensitive = stats.byPropertyType.sensitive > 0;
  const paidPct = (stats.paidCount / total) * 100;
  const partialPct = (stats.partialCount / total) * 100;
  const unpaidPct = (stats.unpaidCount / total) * 100;
  const exemptPct = (stats.exemptCount / total) * 100;
  const patId = `pat-${block.id}`;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${block.name} (${stats.totalProperties} properties)`}
      className={`group flex flex-col items-center rounded-lg border px-1.5 py-1 shadow-lg transition-transform hover:scale-105 ${
        selected
          ? 'border-white bg-slate-950/95 ring-2 ring-sky-400'
          : 'border-slate-700/90 bg-slate-950/88'
      }`}
    >
      <div className="flex items-center gap-1 text-[10px] font-semibold text-white whitespace-nowrap">
        {hasSensitive ? (
          <ShieldAlert className="h-3 w-3 text-pink-400" aria-hidden="true" />
        ) : (
          <Eye className="h-3 w-3 text-sky-400" aria-hidden="true" />
        )}
        <span>{block.code}</span>
        <span className="rounded bg-slate-800 px-1 py-0 text-[9px] font-mono tabular-nums text-slate-200">
          {stats.totalProperties}
        </span>
      </div>
      <svg width="64" height="8" viewBox="0 0 100 8" className="mt-1 overflow-hidden rounded-sm border border-slate-700/80" aria-hidden="true">
        <defs>
          <pattern id={`${patId}-u`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill={colors.unpaid} />
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
          </pattern>
          <pattern id={`${patId}-p`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill={colors.partial} />
            <circle cx="3" cy="3" r="1.1" fill="rgba(255,255,255,0.55)" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={paidPct} height="8" fill={colors.paid} />
        <rect
          x={paidPct}
          y="0"
          width={partialPct}
          height="8"
          fill={colors.patternsEnabled ? `url(#${patId}-p)` : colors.partial}
        />
        <rect
          x={paidPct + partialPct}
          y="0"
          width={unpaidPct}
          height="8"
          fill={colors.patternsEnabled ? `url(#${patId}-u)` : colors.unpaid}
        />
        <rect x={paidPct + partialPct + unpaidPct} y="0" width={exemptPct} height="8" fill={colors.exempt} />
      </svg>
    </button>
  );
}

/** Imperative Google Maps vector overlays (stored strictly in useRef). */
function GoogleOverlays({
  wards,
  blocks,
  filters,
  session,
  viewMode,
  heatmapOn,
  colors,
  selectedWardId,
  selectedBlockId,
  selectedCellIds,
  drawMode,
  draftBlock,
  focusTarget,
  onSelectWard,
  onSelectBlock,
  onSelectCell,
  onMapClickInDraw,
  onZoomChange,
}: Omit<TaxMapCanvasProps, 'provider' | 'lang'>) {
  const map = useMap();
  const overlaysRef = useRef<Array<google.maps.Polygon | google.maps.Circle>>([]);
  const [zoom, setZoom] = useState<number>(13);

  const callbacksRef = useRef({ onSelectWard, onSelectBlock, onSelectCell, onMapClickInDraw, onZoomChange });
  callbacksRef.current = { onSelectWard, onSelectBlock, onSelectCell, onMapClickInDraw, onZoomChange };

  useEffect(() => {
    if (!map) return;
    const zListener = map.addListener('zoom_changed', () => {
      const z = map.getZoom() ?? 13;
      setZoom(z);
      callbacksRef.current.onZoomChange?.(z);
    });
    const clickListener = map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (drawMode && e.latLng) {
        callbacksRef.current.onMapClickInDraw({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      }
    });
    return () => {
      zListener.remove();
      clickListener.remove();
    };
  }, [map, drawMode]);

  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo(focusTarget.center);
    map.setZoom(focusTarget.zoom);
  }, [map, focusTarget?.nonce]);

  const taxScope = effectiveTaxScope(session, filters.taxType);

  useEffect(() => {
    if (!map) return;
    for (const ov of overlaysRef.current) ov.setMap(null);
    overlaysRef.current = [];

    // 1. Ward polygons shaded by collection efficiency gradient
    for (const ward of wards) {
      if (!canRoleViewWard(session, ward.id)) continue;
      if (filters.wardId !== 'all' && ward.id !== filters.wardId) continue;

      const stats = getWardStats(ward.id, blocks, taxScope);
      const isSelected = ward.id === selectedWardId;
      const wardPoly = new google.maps.Polygon({
        paths: ward.boundary,
        fillColor: efficiencyColor(stats.efficiencyPct, colors),
        fillOpacity: isSelected ? 0.16 : zoom >= 15 ? 0.08 : 0.24,
        strokeColor: isSelected ? '#ffffff' : '#0f172a',
        strokeOpacity: isSelected ? 0.95 : 0.65,
        strokeWeight: isSelected ? 3 : 1.5,
        clickable: !drawMode,
        zIndex: 1,
        map,
      });
      wardPoly.addListener('click', () => callbacksRef.current.onSelectWard(ward.id));
      overlaysRef.current.push(wardPoly);
    }

    // 2. Blocks & individual home cells
    for (const block of blocks) {
      if (!canRoleViewWard(session, block.wardId)) continue;
      if (filters.wardId !== 'all' && block.wardId !== filters.wardId) continue;

      const bStats = getBlockStats(block, taxScope);
      if (heatmapOn && bStats.outstanding > 0) {
        const radius = Math.max(45, Math.min(340, Math.sqrt(bStats.outstanding) * 0.28));
        const heat = new google.maps.Circle({
          center: block.center,
          radius,
          fillColor: colors.unpaid,
          fillOpacity: Math.min(0.45, 0.14 + (bStats.outstanding / 2500000) * 0.3),
          strokeColor: colors.unpaid,
          strokeOpacity: 0.4,
          strokeWeight: 1,
          clickable: false,
          zIndex: 2,
          map,
        });
        overlaysRef.current.push(heat);
      }

      // Block outline
      const isBlkSel = block.id === selectedBlockId;
      const blkOutline = new google.maps.Polygon({
        paths: getBlockOutline(block),
        fillOpacity: 0,
        strokeColor: isBlkSel ? '#ffffff' : '#1e293b',
        strokeOpacity: isBlkSel ? 1 : 0.75,
        strokeWeight: isBlkSel ? 3 : 1.6,
        clickable: false,
        zIndex: 3,
        map,
      });
      overlaysRef.current.push(blkOutline);

      // Individual cells
      for (const cell of block.cells) {
        const vis = computeCellVisual(cell, viewMode, taxScope, colors);
        const isCellSel = selectedCellIds.includes(cell.id);
        const poly = new google.maps.Polygon({
          paths: cell.polygon,
          fillColor: vis.fill,
          fillOpacity: isCellSel ? 0.88 : vis.fillOpacity,
          strokeColor: isCellSel ? '#ffffff' : vis.stroke,
          strokeOpacity: 0.92,
          strokeWeight: isCellSel ? 3 : vis.strokeWeight,
          clickable: !drawMode,
          zIndex: isCellSel ? 6 : 4,
          map,
        });
        poly.addListener('click', (e: google.maps.PolyMouseEvent) => {
          const de = e.domEvent as MouseEvent | undefined;
          const additive = Boolean(de && (de.shiftKey || de.metaKey || de.ctrlKey));
          callbacksRef.current.onSelectCell(cell, additive);
        });
        overlaysRef.current.push(poly);
      }
    }

    // 3. Draft Block preview while drawing
    if (draftBlock) {
      const draftPoly = new google.maps.Polygon({
        paths: getBlockOutline(draftBlock),
        fillColor: '#38bdf8',
        fillOpacity: 0.25,
        strokeColor: '#0284c7',
        strokeOpacity: 1,
        strokeWeight: 2.5,
        clickable: false,
        zIndex: 10,
        map,
      });
      overlaysRef.current.push(draftPoly);
    }

    return () => {
      for (const ov of overlaysRef.current) ov.setMap(null);
      overlaysRef.current = [];
    };
  }, [
    map,
    wards,
    blocks,
    filters.wardId,
    taxScope,
    session,
    viewMode,
    heatmapOn,
    colors,
    selectedWardId,
    selectedBlockId,
    selectedCellIds,
    drawMode,
    draftBlock,
    zoom,
  ]);

  return (
    <>
      {wards
        .filter((w) => canRoleViewWard(session, w.id) && (filters.wardId === 'all' || w.id === filters.wardId))
        .map((ward) => {
          const stats = getWardStats(ward.id, blocks, taxScope);
          if (zoom >= 16) return null;
          return (
            <AdvancedMarker key={ward.id} position={ward.center} zIndex={5}>
              <button
                type="button"
                onClick={() => onSelectWard(ward.id)}
                className={`rounded-md border px-2 py-1 text-left shadow-md transition-transform hover:scale-105 ${
                  ward.id === selectedWardId
                    ? 'border-sky-400 bg-slate-950 text-white'
                    : 'border-slate-700/90 bg-slate-900/92 text-slate-100'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap">
                  <span>W{ward.wardNumber} · {ward.name}</span>
                  <span
                    className="font-mono text-[10px] tabular-nums"
                    style={{ color: efficiencyColor(stats.efficiencyPct, colors) }}
                  >
                    {stats.efficiencyPct}%
                  </span>
                </div>
              </button>
            </AdvancedMarker>
          );
        })}

      {blocks
        .filter((b) => canRoleViewWard(session, b.wardId) && (filters.wardId === 'all' || b.wardId === filters.wardId))
        .map((block) => (
          <AdvancedMarker key={block.id} position={block.center} zIndex={8}>
            <BlockStatusBadge
              block={block}
              taxScope={taxScope}
              colors={colors}
              selected={block.id === selectedBlockId}
              onClick={() => onSelectBlock(block.id)}
            />
          </AdvancedMarker>
        ))}

      {draftBlock && (
        <AdvancedMarker position={draftBlock.center} zIndex={12}>
          <div className="rounded bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow whitespace-nowrap">
            Draft {draftBlock.rows}×{draftBlock.cols} ({Math.round(draftBlock.widthMeters)}m × {Math.round(draftBlock.heightMeters)}m)
          </div>
        </AdvancedMarker>
      )}
    </>
  );
}

/** Interactive Vector GIS adapter used when Mapbox or OpenStreetMap adapter mode is selected. */
function VectorAdapterMap({
  provider,
  wards,
  blocks,
  filters,
  session,
  viewMode,
  heatmapOn,
  colors,
  selectedWardId,
  selectedBlockId,
  selectedCellIds,
  drawMode,
  draftBlock,
  onSelectWard,
  onSelectBlock,
  onSelectCell,
  onMapClickInDraw,
}: Omit<TaxMapCanvasProps, 'lang' | 'focusTarget' | 'onZoomChange'>) {
  const [zoomScale, setZoomScale] = useState(1);
  const taxScope = effectiveTaxScope(session, filters.taxType);

  const visibleWards = useMemo(
    () => wards.filter((w) => canRoleViewWard(session, w.id) && (filters.wardId === 'all' || w.id === filters.wardId)),
    [wards, session, filters.wardId]
  );

  const bounds = useMemo(() => {
    const pts = visibleWards.flatMap((w) => w.boundary);
    if (pts.length === 0) {
      return { minLat: 26.83, maxLat: 26.9, minLng: 80.89, maxLng: 81.02 };
    }
    const pad = 0.008;
    return {
      minLat: Math.min(...pts.map((p) => p.lat)) - pad,
      maxLat: Math.max(...pts.map((p) => p.lat)) + pad,
      minLng: Math.min(...pts.map((p) => p.lng)) - pad,
      maxLng: Math.max(...pts.map((p) => p.lng)) + pad,
    };
  }, [visibleWards]);

  const W = 1000;
  const H = 640;
  const project = (p: LatLng) => ({
    x: ((p.lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng)) * W,
    y: H - ((p.lat - bounds.minLat) / Math.max(0.0001, bounds.maxLat - bounds.minLat)) * H,
  });
  const unproject = (x: number, y: number): LatLng => ({
    lng: bounds.minLng + (x / W) * (bounds.maxLng - bounds.minLng),
    lat: bounds.minLat + ((H - y) / H) * (bounds.maxLat - bounds.minLat),
  });
  const ptsStr = (poly: LatLng[]) => poly.map((p) => { const pr = project(p); return `${pr.x.toFixed(1)},${pr.y.toFixed(1)}`; }).join(' ');

  return (
    <div className={`relative h-full w-full overflow-hidden ${provider === 'mapbox' ? 'bg-[#0c1628]' : 'bg-[#e8edf2]'}`}>
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2 rounded-md border border-slate-700/70 bg-slate-950/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100">
        <Layers className="h-3.5 w-3.5 text-sky-400" />
        <span>
          {provider === 'mapbox' ? 'Mapbox Vector Adapter (Swappable Preview)' : 'OpenStreetMap Adapter (Swappable Preview)'}
        </span>
      </div>

      <div className="absolute bottom-20 right-3 z-20 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.min(3.5, +(s + 0.35).toFixed(2)))}
          aria-label="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-950/90 text-slate-100 hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoomScale((s) => Math.max(1, +(s - 0.35).toFixed(2)))}
          aria-label="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-950/90 text-slate-100 hover:bg-slate-800"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`h-full w-full ${drawMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
        style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center', transition: 'transform 180ms ease' }}
        onClick={(e) => {
          if (!drawMode) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * W;
          const y = ((e.clientY - rect.top) / rect.height) * H;
          onMapClickInDraw(unproject(x, y));
        }}
      >
        <defs>
          <pattern id="gis-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke={provider === 'mapbox' ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.2)'}
              strokeWidth="1"
            />
          </pattern>
          <pattern id="cb-unpaid" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill={colors.unpaid} />
            <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.45)" strokeWidth="2.5" />
          </pattern>
          <pattern id="cb-partial" width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill={colors.partial} />
            <circle cx="4" cy="4" r="1.4" fill="rgba(255,255,255,0.55)" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#gis-grid)" />

        {/* Stylized Gomti river reference line */}
        <path
          d="M 0 190 Q 260 220 480 280 T 1000 390"
          fill="none"
          stroke={provider === 'mapbox' ? '#1e3a5f' : '#93c5fd'}
          strokeWidth="18"
          opacity="0.65"
        />

        {visibleWards.map((w) => {
          const stats = getWardStats(w.id, blocks, taxScope);
          const c = project(w.center);
          return (
            <g key={w.id} onClick={() => !drawMode && onSelectWard(w.id)}>
              <polygon
                points={ptsStr(w.boundary)}
                fill={efficiencyColor(stats.efficiencyPct, colors)}
                fillOpacity={w.id === selectedWardId ? 0.34 : 0.2}
                stroke={w.id === selectedWardId ? (provider === 'mapbox' ? '#ffffff' : '#0f172a') : '#475569'}
                strokeWidth={w.id === selectedWardId ? 3 : 1.5}
              />
              <text
                x={c.x}
                y={c.y - 28}
                textAnchor="middle"
                fontSize="13"
                fontWeight="700"
                fill={provider === 'mapbox' ? '#f8fafc' : '#0f172a'}
              >
                W{w.wardNumber} · {w.name} ({stats.efficiencyPct}%)
              </text>
            </g>
          );
        })}

        {blocks
          .filter((b) => canRoleViewWard(session, b.wardId) && (filters.wardId === 'all' || b.wardId === filters.wardId))
          .map((block) => {
            const bStats = getBlockStats(block, taxScope);
            const bc = project(block.center);
            return (
              <g key={block.id}>
                {heatmapOn && bStats.outstanding > 0 && (
                  <circle
                    cx={bc.x}
                    cy={bc.y}
                    r={Math.max(18, Math.min(72, Math.sqrt(bStats.outstanding) * 0.08))}
                    fill={colors.unpaid}
                    opacity={0.28}
                  />
                )}
                {block.cells.map((cell) => {
                  const vis = computeCellVisual(cell, viewMode, taxScope, colors);
                  const totals = getCellTotals(cell, taxScope);
                  const fillVal =
                    colors.patternsEnabled && (viewMode === 'payment' || viewMode === 'combined')
                      ? totals.status === 'unpaid'
                        ? 'url(#cb-unpaid)'
                        : totals.status === 'partial'
                          ? 'url(#cb-partial)'
                          : vis.fill
                      : vis.fill;
                  return (
                    <polygon
                      key={cell.id}
                      points={ptsStr(cell.polygon)}
                      fill={fillVal}
                      fillOpacity={selectedCellIds.includes(cell.id) ? 0.95 : vis.fillOpacity + 0.12}
                      stroke={selectedCellIds.includes(cell.id) ? '#ffffff' : vis.stroke}
                      strokeWidth={selectedCellIds.includes(cell.id) ? 2.5 : 1.1}
                      onClick={(e) => {
                        if (drawMode) return;
                        e.stopPropagation();
                        onSelectCell(cell, e.shiftKey || e.metaKey || e.ctrlKey);
                      }}
                    />
                  );
                })}
                <g
                  onClick={(e) => {
                    if (drawMode) return;
                    e.stopPropagation();
                    onSelectBlock(block.id);
                  }}
                >
                  <rect
                    x={bc.x - 28}
                    y={bc.y - 11}
                    width="56"
                    height="20"
                    rx="4"
                    fill="#0f172a"
                    stroke={block.id === selectedBlockId ? '#38bdf8' : '#64748b'}
                    strokeWidth="1.5"
                  />
                  <text x={bc.x} y={bc.y + 3} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#f8fafc">
                    {block.code} ({block.cells.length})
                  </text>
                </g>
              </g>
            );
          })}

        {draftBlock && (
          <polygon
            points={ptsStr(getBlockOutline(draftBlock))}
            fill="#38bdf8"
            fillOpacity="0.3"
            stroke="#0284c7"
            strokeWidth="2.5"
            strokeDasharray="6 3"
          />
        )}
      </svg>
    </div>
  );
}

export function TaxMapCanvas(props: TaxMapCanvasProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (props.provider !== 'google' || !apiKey) {
    return (
      <div className="relative h-full w-full">
        {props.provider === 'google' && !apiKey && (
          <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-100">
            <MapPin className="h-3.5 w-3.5" />
            <span>VITE_GOOGLE_MAPS_API_KEY not set — showing swappable vector GIS adapter</span>
          </div>
        )}
        <VectorAdapterMap
          provider={props.provider === 'google' ? 'osm' : props.provider}
          wards={props.wards}
          blocks={props.blocks}
          filters={props.filters}
          session={props.session}
          viewMode={props.viewMode}
          heatmapOn={props.heatmapOn}
          colors={props.colors}
          selectedWardId={props.selectedWardId}
          selectedBlockId={props.selectedBlockId}
          selectedCellIds={props.selectedCellIds}
          drawMode={props.drawMode}
          draftBlock={props.draftBlock}
          onSelectWard={props.onSelectWard}
          onSelectBlock={props.onSelectBlock}
          onSelectCell={props.onSelectCell}
          onMapClickInDraw={props.onMapClickInDraw}
        />
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-950/88 px-2.5 py-1 text-[11px] font-semibold text-slate-100">
        <Compass className="h-3.5 w-3.5 text-emerald-400" />
        <span>Google Maps · Lucknow ({LUCKNOW_CENTER.lat.toFixed(4)}°N, {LUCKNOW_CENTER.lng.toFixed(4)}°E)</span>
      </div>
      <APIProvider
        apiKey={apiKey}
        language={props.lang === 'hi' ? 'hi' : 'en'}
        region="IN"
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={LUCKNOW_CENTER}
          defaultZoom={13}
          gestureHandling="greedy"
          streetViewControl={false}
          fullscreenControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <GoogleOverlays
            wards={props.wards}
            blocks={props.blocks}
            filters={props.filters}
            session={props.session}
            viewMode={props.viewMode}
            heatmapOn={props.heatmapOn}
            colors={props.colors}
            selectedWardId={props.selectedWardId}
            selectedBlockId={props.selectedBlockId}
            selectedCellIds={props.selectedCellIds}
            drawMode={props.drawMode}
            draftBlock={props.draftBlock}
            focusTarget={props.focusTarget}
            onSelectWard={props.onSelectWard}
            onSelectBlock={props.onSelectBlock}
            onSelectCell={props.onSelectCell}
            onMapClickInDraw={props.onMapClickInDraw}
            onZoomChange={props.onZoomChange}
          />
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
