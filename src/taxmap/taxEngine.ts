import type {
  Block,
  ConfidenceLevel,
  FilterState,
  ImportValidationResult,
  LatLng,
  PaymentStatus,
  PropertyCell,
  PropertyType,
  TaxAccount,
  TaxSummaryStats,
  TaxType,
  UserSession,
  Ward,
} from './types';

export const ALL_TAX_TYPES: TaxType[] = [
  'property',
  'water',
  'electricity',
  'road',
  'land',
  'other',
];

export const ALL_PROPERTY_TYPES: PropertyType[] = [
  'residential',
  'commercial',
  'industrial',
  'institutional',
  'sensitive',
];

const METERS_PER_DEG_LAT = 111320;

export function metersPerDegLng(lat: number): number {
  return 111320 * Math.cos((lat * Math.PI) / 180);
}

/** Convert local meter offset (dx east, dy north) rotated by deg around center into LatLng. */
export function localToLatLng(
  center: LatLng,
  dxMeters: number,
  dyMeters: number,
  rotationDeg: number
): LatLng {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dxMeters * cos - dyMeters * sin;
  const ry = dxMeters * sin + dyMeters * cos;
  return {
    lat: center.lat + ry / METERS_PER_DEG_LAT,
    lng: center.lng + rx / metersPerDegLng(center.lat),
  };
}

export function getBlockOutline(block: Pick<Block, 'center' | 'widthMeters' | 'heightMeters' | 'rotationDeg'>): LatLng[] {
  const hw = block.widthMeters / 2;
  const hh = block.heightMeters / 2;
  return [
    localToLatLng(block.center, -hw, hh, block.rotationDeg),
    localToLatLng(block.center, hw, hh, block.rotationDeg),
    localToLatLng(block.center, hw, -hh, block.rotationDeg),
    localToLatLng(block.center, -hw, -hh, block.rotationDeg),
  ];
}

export function polygonCentroid(poly: LatLng[]): LatLng {
  if (poly.length === 0) return { lat: 26.8467, lng: 80.9462 };
  let lat = 0;
  let lng = 0;
  for (const p of poly) {
    lat += p.lat;
    lng += p.lng;
  }
  return { lat: lat / poly.length, lng: lng / poly.length };
}

export function autoEstimateGrid(
  widthMeters: number,
  heightMeters: number,
  avgPlotSizeSqm: number
): { rows: number; cols: number; totalCells: number } {
  const safeArea = Math.max(15, avgPlotSizeSqm);
  const totalArea = Math.max(100, widthMeters * heightMeters);
  const targetCount = Math.max(1, Math.min(64, Math.round(totalArea / safeArea)));
  const aspect = Math.max(0.25, Math.min(4, widthMeters / Math.max(1, heightMeters)));
  const cols = Math.max(1, Math.min(12, Math.round(Math.sqrt(targetCount * aspect))));
  const rows = Math.max(1, Math.min(12, Math.round(targetCount / cols)));
  return { rows, cols, totalCells: rows * cols };
}

export function computeBlockAverageRate(
  cells: PropertyCell[],
  manualRate?: number | null,
  overrideReason?: string
): {
  autoCalculatedRate: number;
  appliedRate: number;
  sampledCount: number;
  formula: string;
  overridden: boolean;
} {
  const sampled = cells.filter(
    (c) =>
      c.propertyType !== 'sensitive' &&
      (c.confidence === 'verified' || c.confidence === 'partially_verified') &&
      c.areaSqm > 0
  );

  const numerator = sampled.reduce((sum, c) => {
    const propTax = c.taxAccounts.find((a) => a.taxType === 'property');
    const due = propTax ? propTax.amountDue : c.estimatedRate;
    return sum + due;
  }, 0);
  const totalArea = sampled.reduce((sum, c) => sum + c.areaSqm, 0);

  const autoCalculatedRate =
    sampled.length > 0 && totalArea > 0
      ? Math.round(numerator / totalArea)
      : cells.length > 0
        ? Math.round(
            cells.reduce((s, c) => s + c.estimatedRate, 0) / cells.length /
              Math.max(1, cells[0].areaSqm || 60)
          )
        : 120;

  const overridden = typeof manualRate === 'number' && manualRate > 0 && Boolean(overrideReason?.trim());
  const appliedRate = overridden ? Math.round(manualRate!) : autoCalculatedRate;
  const formula =
    sampled.length > 0 && totalArea > 0
      ? `Σ Demand (₹${numerator.toLocaleString('en-IN')}) ÷ Σ Area (${Math.round(totalArea)} m²) across ${sampled.length} sampled properties = ₹${autoCalculatedRate}/m²`
      : `Default ward benchmark rate = ₹${autoCalculatedRate}/m² (no verified samples yet)`;

  return { autoCalculatedRate, appliedRate, sampledCount: sampled.length, formula, overridden };
}

function makeCellPolygon(
  block: Pick<Block, 'center' | 'widthMeters' | 'heightMeters' | 'rotationDeg' | 'rows' | 'cols'>,
  row: number,
  col: number,
  rowSpan: number,
  colSpan: number
): LatLng[] {
  const cellW = block.widthMeters / block.cols;
  const cellH = block.heightMeters / block.rows;
  const x0 = -block.widthMeters / 2 + col * cellW;
  const x1 = x0 + colSpan * cellW;
  const y1 = block.heightMeters / 2 - row * cellH;
  const y0 = y1 - rowSpan * cellH;
  return [
    localToLatLng(block.center, x0, y1, block.rotationDeg),
    localToLatLng(block.center, x1, y1, block.rotationDeg),
    localToLatLng(block.center, x1, y0, block.rotationDeg),
    localToLatLng(block.center, x0, y0, block.rotationDeg),
  ];
}

export function buildEstimatedTaxAccounts(
  cellCode: string,
  annualBaseDemand: number,
  financialYear = '2025-26'
): TaxAccount[] {
  const splits: Record<TaxType, number> = {
    property: 0.45,
    water: 0.16,
    electricity: 0.2,
    road: 0.08,
    land: 0.07,
    other: 0.04,
  };
  return ALL_TAX_TYPES.map((taxType) => ({
    taxType,
    amountDue: Math.round(annualBaseDemand * splits[taxType]),
    amountPaid: 0,
    dueDate: '2026-03-31',
    lastPaymentDate: null,
    arrears: 0,
    penalty: 0,
    consumerNumber: `${taxType.slice(0, 3).toUpperCase()}-${cellCode}`,
    financialYear,
    paymentHistory: [],
  }));
}

/** Subdivide a rectangular block into rows x cols home cells flagged as "estimated". */
export function subdivideBlock(
  block: Omit<Block, 'cells' | 'rows' | 'cols'>,
  rows: number,
  cols: number,
  existingCells?: PropertyCell[]
): Block {
  const safeRows = Math.max(1, Math.min(12, Math.round(rows)));
  const safeCols = Math.max(1, Math.min(12, Math.round(cols)));
  const cellArea = (block.widthMeters / safeCols) * (block.heightMeters / safeRows);
  const fullBlock: Block = {
    ...block,
    rows: safeRows,
    cols: safeCols,
    cells: [],
  };

  const cells: PropertyCell[] = [];
  for (let r = 0; r < safeRows; r++) {
    for (let c = 0; c < safeCols; c++) {
      const idx = r * safeCols + c + 1;
      const existing = existingCells?.find((ec) => ec.row === r && ec.col === c);
      const cellCode = `${block.code}-R${r + 1}C${c + 1}`;
      const estimatedDemand = Math.round(cellArea * block.avgRateSqm);

      if (existing) {
        cells.push({
          ...existing,
          row: r,
          col: c,
          rowSpan: 1,
          colSpan: 1,
          areaSqm: Math.round(cellArea),
          polygon: makeCellPolygon(fullBlock, r, c, 1, 1),
        });
      } else {
        cells.push({
          id: `${block.id}-cell-${idx}`,
          blockId: block.id,
          wardId: block.wardId,
          row: r,
          col: c,
          rowSpan: 1,
          colSpan: 1,
          polygon: makeCellPolygon(fullBlock, r, c, 1, 1),
          propertyId: null,
          ownerName: `Unverified Parcel ${idx}`,
          address: `${block.name}, Grid ${r + 1}-${c + 1}`,
          landmark: block.name,
          propertyType: 'residential',
          confidence: 'estimated',
          estimatedRate: estimatedDemand,
          isManualOverride: false,
          lastSurveyDate: null,
          households: 1,
          areaSqm: Math.round(cellArea),
          phoneMasked: '+91 98••••••00',
          waterConsumerNo: 'Pending',
          electricityConsumerNo: 'Pending',
          bhulekhKhataNo: 'Pending',
          documents: [],
          taxAccounts: buildEstimatedTaxAccounts(cellCode, estimatedDemand),
          surveyLogs: [],
        });
      }
    }
  }
  fullBlock.cells = cells;
  return fullBlock;
}

/** Recompute all cell polygons whenever a block moves, resizes, or rotates. */
export function recalculateBlockPolygons(block: Block): Block {
  return {
    ...block,
    cells: block.cells.map((cell) => ({
      ...cell,
      polygon: makeCellPolygon(block, cell.row, cell.col, cell.rowSpan, cell.colSpan),
      areaSqm: Math.round(
        (block.widthMeters / block.cols) *
          cell.colSpan *
          ((block.heightMeters / block.rows) * cell.rowSpan)
      ),
    })),
  };
}

/** Merge two or more cells in the same block into a single bounding cell. */
export function mergeCells(block: Block, cellIds: string[]): Block {
  if (cellIds.length < 2) return block;
  const targets = block.cells.filter((c) => cellIds.includes(c.id));
  if (targets.length < 2) return block;

  const minRow = Math.min(...targets.map((c) => c.row));
  const minCol = Math.min(...targets.map((c) => c.col));
  const maxRow = Math.max(...targets.map((c) => c.row + c.rowSpan));
  const maxCol = Math.max(...targets.map((c) => c.col + c.colSpan));

  const primary = targets[0];
  const mergedArea = targets.reduce((s, c) => s + c.areaSqm, 0);
  const mergedHouseholds = targets.reduce((s, c) => s + c.households, 0);
  const mergedTaxAccounts: TaxAccount[] = ALL_TAX_TYPES.map((taxType) => {
    const matching = targets
      .map((t) => t.taxAccounts.find((a) => a.taxType === taxType))
      .filter((a): a is TaxAccount => Boolean(a));
    return {
      taxType,
      amountDue: matching.reduce((s, a) => s + a.amountDue, 0),
      amountPaid: matching.reduce((s, a) => s + a.amountPaid, 0),
      arrears: matching.reduce((s, a) => s + a.arrears, 0),
      penalty: matching.reduce((s, a) => s + a.penalty, 0),
      dueDate: matching[0]?.dueDate ?? '2026-03-31',
      lastPaymentDate: matching.map((a) => a.lastPaymentDate).filter(Boolean).sort().pop() ?? null,
      consumerNumber: matching[0]?.consumerNumber ?? `${taxType}-MERGED`,
      financialYear: matching[0]?.financialYear ?? '2025-26',
      paymentHistory: matching.flatMap((a) => a.paymentHistory),
    };
  });

  const mergedCell: PropertyCell = {
    ...primary,
    row: minRow,
    col: minCol,
    rowSpan: maxRow - minRow,
    colSpan: maxCol - minCol,
    polygon: makeCellPolygon(block, minRow, minCol, maxRow - minRow, maxCol - minCol),
    areaSqm: mergedArea,
    households: mergedHouseholds,
    estimatedRate: targets.reduce((s, c) => s + c.estimatedRate, 0),
    taxAccounts: mergedTaxAccounts,
  };

  // Also absorb any unrequested cells covered by the bounding rectangle
  const kept = block.cells.filter((c) => {
    if (cellIds.includes(c.id)) return false;
    const overlap =
      c.row < maxRow &&
      c.row + c.rowSpan > minRow &&
      c.col < maxCol &&
      c.col + c.colSpan > minCol;
    return !overlap;
  });

  return { ...block, cells: [...kept, mergedCell] };
}

/** Split a cell into two halves along vertical ('col') or horizontal ('row') axis. */
export function splitCell(block: Block, cellId: string, axis: 'row' | 'col'): Block {
  const target = block.cells.find((c) => c.id === cellId);
  if (!target) return block;

  let nextBlock = block;
  let rowSpanA = target.rowSpan;
  let colSpanA = target.colSpan;

  if (axis === 'col') {
    if (target.colSpan === 1) {
      // Double grid columns to keep grid coordinates integer-aligned
      const newCols = block.cols * 2;
      if (newCols > 24) return block;
      nextBlock = {
        ...block,
        cols: newCols,
        cells: block.cells.map((c) => ({ ...c, col: c.col * 2, colSpan: c.colSpan * 2 })),
      };
    }
  } else {
    if (target.rowSpan === 1) {
      const newRows = block.rows * 2;
      if (newRows > 24) return block;
      nextBlock = {
        ...block,
        rows: newRows,
        cells: block.cells.map((c) => ({ ...c, row: c.row * 2, rowSpan: c.rowSpan * 2 })),
      };
    }
  }

  const shiftedTarget = nextBlock.cells.find((c) => c.id === cellId)!;
  rowSpanA = axis === 'row' ? Math.floor(shiftedTarget.rowSpan / 2) : shiftedTarget.rowSpan;
  colSpanA = axis === 'col' ? Math.floor(shiftedTarget.colSpan / 2) : shiftedTarget.colSpan;
  const rowSpanB = axis === 'row' ? shiftedTarget.rowSpan - rowSpanA : shiftedTarget.rowSpan;
  const colSpanB = axis === 'col' ? shiftedTarget.colSpan - colSpanA : shiftedTarget.colSpan;

  const halfAccounts = (factor: number, suffix: string): TaxAccount[] =>
    shiftedTarget.taxAccounts.map((a) => ({
      ...a,
      amountDue: Math.round(a.amountDue * factor),
      amountPaid: Math.round(a.amountPaid * factor),
      arrears: Math.round(a.arrears * factor),
      penalty: Math.round(a.penalty * factor),
      consumerNumber: `${a.consumerNumber}-${suffix}`,
      paymentHistory: factor === 0.5 ? a.paymentHistory : [],
    }));

  const cellA: PropertyCell = {
    ...shiftedTarget,
    rowSpan: rowSpanA,
    colSpan: colSpanA,
    areaSqm: Math.max(1, Math.round(shiftedTarget.areaSqm / 2)),
    estimatedRate: Math.round(shiftedTarget.estimatedRate / 2),
    taxAccounts: halfAccounts(0.5, 'A'),
    polygon: makeCellPolygon(nextBlock, shiftedTarget.row, shiftedTarget.col, rowSpanA, colSpanA),
  };
  const cellB: PropertyCell = {
    ...shiftedTarget,
    id: `${shiftedTarget.id}-S${Date.now().toString(36).slice(-3)}`,
    propertyId: null,
    ownerName: `${shiftedTarget.ownerName} (Split B)`,
    row: axis === 'row' ? shiftedTarget.row + rowSpanA : shiftedTarget.row,
    col: axis === 'col' ? shiftedTarget.col + colSpanA : shiftedTarget.col,
    rowSpan: rowSpanB,
    colSpan: colSpanB,
    confidence: 'estimated',
    areaSqm: Math.max(1, shiftedTarget.areaSqm - cellA.areaSqm),
    estimatedRate: shiftedTarget.estimatedRate - cellA.estimatedRate,
    taxAccounts: halfAccounts(0.5, 'B'),
    polygon: makeCellPolygon(
      nextBlock,
      axis === 'row' ? shiftedTarget.row + rowSpanA : shiftedTarget.row,
      axis === 'col' ? shiftedTarget.col + colSpanA : shiftedTarget.col,
      rowSpanB,
      colSpanB
    ),
  };

  return recalculateBlockPolygons({
    ...nextBlock,
    cells: [...nextBlock.cells.filter((c) => c.id !== cellId), cellA, cellB],
  });
}

export function getCellTotals(
  cell: PropertyCell,
  taxType: TaxType | 'all' = 'all'
): { demand: number; paid: number; arrears: number; penalty: number; outstanding: number; status: PaymentStatus } {
  if (cell.propertyType === 'sensitive' && cell.exemptReason) {
    return { demand: 0, paid: 0, arrears: 0, penalty: 0, outstanding: 0, status: 'exempt' };
  }
  const accounts =
    taxType === 'all' ? cell.taxAccounts : cell.taxAccounts.filter((a) => a.taxType === taxType);
  const demand = accounts.reduce((s, a) => s + a.amountDue, 0);
  const paid = accounts.reduce((s, a) => s + a.amountPaid, 0);
  const arrears = accounts.reduce((s, a) => s + a.arrears, 0);
  const penalty = accounts.reduce((s, a) => s + a.penalty, 0);
  const totalOwed = demand + arrears + penalty;
  const outstanding = Math.max(0, totalOwed - paid);

  let status: PaymentStatus = 'unpaid';
  if (totalOwed === 0) status = 'exempt';
  else if (paid >= totalOwed) status = 'paid';
  else if (paid > 0) status = 'partial';

  return { demand, paid, arrears, penalty, outstanding, status };
}

export function aggregateCells(cells: PropertyCell[], taxType: TaxType | 'all' = 'all'): TaxSummaryStats {
  const byTaxType = ALL_TAX_TYPES.reduce(
    (acc, t) => ({ ...acc, [t]: { demand: 0, collected: 0, outstanding: 0 } }),
    {} as Record<TaxType, { demand: number; collected: number; outstanding: number }>
  );
  const byPropertyType = ALL_PROPERTY_TYPES.reduce(
    (acc, pt) => ({ ...acc, [pt]: 0 }),
    {} as Record<PropertyType, number>
  );
  const confidenceBreakdown: Record<ConfidenceLevel, number> = {
    estimated: 0,
    partially_verified: 0,
    verified: 0,
  };

  let households = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let exemptCount = 0;
  let totalDemand = 0;
  let totalCollected = 0;
  let totalArrears = 0;
  let totalPenalty = 0;

  for (const cell of cells) {
    households += cell.households;
    byPropertyType[cell.propertyType] += 1;
    confidenceBreakdown[cell.confidence] += 1;

    const totals = getCellTotals(cell, taxType);
    if (totals.status === 'paid') paidCount += 1;
    else if (totals.status === 'partial') partialCount += 1;
    else if (totals.status === 'unpaid') unpaidCount += 1;
    else exemptCount += 1;

    totalDemand += totals.demand;
    totalCollected += totals.paid;
    totalArrears += totals.arrears;
    totalPenalty += totals.penalty;

    if (!(cell.propertyType === 'sensitive' && cell.exemptReason)) {
      for (const acc of cell.taxAccounts) {
        const gross = acc.amountDue + acc.arrears + acc.penalty;
        byTaxType[acc.taxType].demand += gross;
        byTaxType[acc.taxType].collected += acc.amountPaid;
        byTaxType[acc.taxType].outstanding += Math.max(0, gross - acc.amountPaid);
      }
    }
  }

  const grossTotal = totalDemand + totalArrears + totalPenalty;
  const outstanding = Math.max(0, grossTotal - totalCollected);
  const efficiencyPct = grossTotal > 0 ? Math.min(100, Math.round((totalCollected / grossTotal) * 1000) / 10) : 100;

  return {
    totalProperties: cells.length,
    households,
    paidCount,
    partialCount,
    unpaidCount,
    exemptCount,
    totalDemand,
    totalCollected,
    totalArrears,
    totalPenalty,
    outstanding,
    efficiencyPct,
    byTaxType,
    byPropertyType,
    confidenceBreakdown,
  };
}

export function getBlockStats(block: Block, taxType: TaxType | 'all' = 'all'): TaxSummaryStats {
  return aggregateCells(block.cells, taxType);
}

export function getWardStats(wardId: string, blocks: Block[], taxType: TaxType | 'all' = 'all'): TaxSummaryStats {
  const cells = blocks.filter((b) => b.wardId === wardId).flatMap((b) => b.cells);
  return aggregateCells(cells, taxType);
}

/** RBAC Helpers */
export function canRoleViewWard(session: UserSession, wardId: string): boolean {
  if (session.role === 'ward_officer' && session.assignedWardIds?.length) {
    return session.assignedWardIds.includes(wardId);
  }
  return true;
}

export function canRoleEditTax(session: UserSession, taxType: TaxType): boolean {
  if (session.role === 'super_admin') return true;
  if (session.role === 'dept_officer') return session.assignedTaxType === taxType;
  return false;
}

export function canRoleModifyGeometry(session: UserSession): boolean {
  return session.role === 'super_admin' || session.role === 'field_surveyor';
}

export function canRoleViewSensitiveOwner(session: UserSession): boolean {
  return session.role === 'super_admin' || session.role === 'auditor';
}

export function maskOwnerIfSensitive(cell: PropertyCell, session: UserSession): string {
  if (cell.propertyType === 'sensitive' && !canRoleViewSensitiveOwner(session)) {
    return `Restricted (${cell.sensitiveCategory || 'Sensitive Facility'})`;
  }
  return cell.ownerName;
}

export function effectiveTaxScope(session: UserSession, selectedTax: TaxType | 'all'): TaxType | 'all' {
  if (session.role === 'dept_officer' && session.assignedTaxType) {
    return session.assignedTaxType;
  }
  return selectedTax;
}

export function filterCells(
  blocks: Block[],
  filters: FilterState,
  session: UserSession,
  referenceDate = new Date('2026-12-28')
): PropertyCell[] {
  const taxScope = effectiveTaxScope(session, filters.taxType);
  const q = filters.search.trim().toLowerCase();

  return blocks
    .filter((b) => canRoleViewWard(session, b.wardId))
    .filter((b) => filters.wardId === 'all' || b.wardId === filters.wardId)
    .flatMap((b) => b.cells)
    .filter((cell) => {
      if (filters.propertyType === 'special_exempt') {
        if (cell.propertyType !== 'sensitive' && !cell.exemptReason) return false;
      } else if (filters.propertyType !== 'all' && cell.propertyType !== filters.propertyType) {
        return false;
      }

      const totals = getCellTotals(cell, taxScope);
      if (filters.paymentStatus !== 'all' && totals.status !== filters.paymentStatus) return false;
      if (totals.outstanding < filters.minDue || totals.outstanding > filters.maxDue) return false;

      if (filters.overdueDays > 0) {
        if (totals.outstanding <= 0) return false;
        const oldestDue = cell.taxAccounts
          .filter((a) => taxScope === 'all' || a.taxType === taxScope)
          .map((a) => new Date(a.dueDate).getTime())
          .sort((a, b) => a - b)[0];
        if (!oldestDue) return false;
        const daysPast = Math.floor((referenceDate.getTime() - oldestDue) / 86400000);
        if (daysPast < filters.overdueDays) return false;
      }

      if (q) {
        const displayOwner = maskOwnerIfSensitive(cell, session).toLowerCase();
        const hit =
          displayOwner.includes(q) ||
          (cell.propertyId ?? '').toLowerCase().includes(q) ||
          cell.address.toLowerCase().includes(q) ||
          cell.landmark.toLowerCase().includes(q) ||
          cell.waterConsumerNo.toLowerCase().includes(q) ||
          cell.electricityConsumerNo.toLowerCase().includes(q) ||
          cell.bhulekhKhataNo.toLowerCase().includes(q);
        if (!hit) return false;
      }

      return true;
    });
}

export function generateCsvExport(cells: PropertyCell[], session: UserSession, taxScope: TaxType | 'all'): string {
  const header = [
    'Property ID',
    'Ward ID',
    'Block ID',
    'Owner Name',
    'Property Type',
    'Confidence',
    'Status',
    'Demand (INR)',
    'Collected (INR)',
    'Arrears (INR)',
    'Penalty (INR)',
    'Outstanding (INR)',
    'Water Consumer No',
    'Electricity Consumer No',
  ].join(',');

  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = cells.map((cell) => {
    const totals = getCellTotals(cell, taxScope);
    return [
      cell.propertyId ?? 'UNLINKED',
      cell.wardId,
      cell.blockId,
      maskOwnerIfSensitive(cell, session),
      cell.propertyType,
      cell.confidence,
      totals.status,
      totals.demand,
      totals.paid,
      totals.arrears,
      totals.penalty,
      totals.outstanding,
      cell.waterConsumerNo,
      cell.electricityConsumerNo,
    ]
      .map(esc)
      .join(',');
  });

  return [header, ...rows].join('\n');
}

export function validateGeoJsonWards(rawText: string): ImportValidationResult {
  const errors: { row: number; message: string }[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      kind: 'wards',
      totalRows: 0,
      validCount: 0,
      errors: [{ row: 1, message: 'Invalid JSON syntax. Upload a GeoJSON FeatureCollection.' }],
    };
  }

  const obj = parsed as { type?: string; features?: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> };
  if (obj?.type !== 'FeatureCollection' || !Array.isArray(obj.features)) {
    return {
      kind: 'wards',
      totalRows: 0,
      validCount: 0,
      errors: [{ row: 1, message: 'Expected GeoJSON FeatureCollection with a features array.' }],
    };
  }

  const previewWards: Ward[] = [];
  obj.features.forEach((feat, idx) => {
    const ring =
      feat.geometry?.type === 'Polygon' && Array.isArray(feat.geometry.coordinates)
        ? (feat.geometry.coordinates[0] as number[][])
        : null;
    if (!ring || ring.length < 3) {
      errors.push({ row: idx + 1, message: 'Feature geometry must be a Polygon with at least 3 coordinates.' });
      return;
    }
    const boundary: LatLng[] = ring.map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) }));
    const name = String(feat.properties?.name ?? feat.properties?.WARD_NAME ?? `Imported Ward ${idx + 1}`);
    const wardNumber = Number(feat.properties?.ward_number ?? feat.properties?.WARD_NO ?? 90 + idx);
    previewWards.push({
      id: `imp-w-${wardNumber}-${Date.now().toString(36).slice(-3)}`,
      wardNumber,
      name,
      nameHi: String(feat.properties?.name_hi ?? name),
      zone: String(feat.properties?.zone ?? 'Imported Zone'),
      population: Number(feat.properties?.population ?? 28000),
      households: Number(feat.properties?.households ?? 5600),
      center: polygonCentroid(boundary),
      boundary,
      isDenseOldCity: Boolean(feat.properties?.is_dense ?? false),
      assignedOfficer: String(feat.properties?.officer ?? 'Assigned Pending'),
    });
  });

  return {
    kind: 'wards',
    totalRows: obj.features.length,
    validCount: previewWards.length,
    errors,
    previewWards,
  };
}

export function validateCsvProperties(rawText: string): ImportValidationResult {
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      kind: 'properties',
      totalRows: 0,
      validCount: 0,
      errors: [{ row: 1, message: 'CSV requires a header row and at least one data row.' }],
    };
  }
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const errors: { row: number; message: string }[] = [];
  const previewCells: Partial<PropertyCell>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const get = (key: string) => {
      const idx = headers.indexOf(key);
      return idx >= 0 ? cols[idx] ?? '' : '';
    };
    const owner = get('owner') || get('owner_name');
    const propId = get('property_id');
    const due = Number(get('amount_due') || get('demand') || '0');
    if (!owner) {
      errors.push({ row: i + 1, message: 'Missing owner / owner_name column value.' });
      continue;
    }
    if (Number.isNaN(due) || due < 0) {
      errors.push({ row: i + 1, message: `Invalid amount_due value "${get('amount_due')}".` });
      continue;
    }
    previewCells.push({
      propertyId: propId || `LMC-IMP-${i}`,
      ownerName: owner,
      address: get('address') || 'Lucknow Imported Parcel',
      estimatedRate: due,
      waterConsumerNo: get('water_id') || 'Pending',
      electricityConsumerNo: get('electricity_id') || 'Pending',
    });
  }

  return {
    kind: 'properties',
    totalRows: lines.length - 1,
    validCount: previewCells.length,
    errors,
    previewCells,
  };
}
