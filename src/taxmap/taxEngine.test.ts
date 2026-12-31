import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoEstimateGrid,
  canRoleEditTax,
  canRoleModifyGeometry,
  canRoleViewWard,
  computeBlockAverageRate,
  maskOwnerIfSensitive,
  mergeCells,
  splitCell,
  subdivideBlock,
} from './taxEngine.ts';
import type { Block, PropertyCell, UserSession } from './types.ts';

const baseBlockMeta: Omit<Block, 'cells' | 'rows' | 'cols'> = {
  id: 'blk-test',
  wardId: 'w-aminabad',
  name: 'Aminabad Test Block',
  code: 'AMN-T1',
  center: { lat: 26.8472, lng: 80.9248 },
  widthMeters: 80,
  heightMeters: 40,
  rotationDeg: 15,
  avgRateSqm: 150,
  autoCalculatedRate: 150,
  sampledCount: 0,
  confidence: 'estimated',
  lastSurveyDate: '2026-12-01',
  assignedSurveyor: 'R. Verma',
  isUnmappedDenseArea: true,
};

test('subdivideBlock generates rows x cols estimated cells with accurate polygons', () => {
  const block = subdivideBlock(baseBlockMeta, 2, 4);
  assert.equal(block.cells.length, 8);
  assert.equal(block.rows, 2);
  assert.equal(block.cols, 4);
  assert.ok(block.cells.every((c) => c.confidence === 'estimated'));
  assert.ok(block.cells.every((c) => c.polygon.length === 4));
  // Each cell is 20m x 20m = 400 sqm, at ₹150/sqm = ₹60,000
  assert.equal(block.cells[0].areaSqm, 400);
  assert.equal(block.cells[0].estimatedRate, 60000);
});

test('autoEstimateGrid computes sensible rows and columns from block dimensions', () => {
  const est = autoEstimateGrid(80, 40, 200);
  assert.equal(est.totalCells, est.rows * est.cols);
  assert.ok(est.totalCells >= 12 && est.totalCells <= 20);
});

test('computeBlockAverageRate averages verified samples and respects override reasons', () => {
  const block = subdivideBlock(baseBlockMeta, 1, 2);
  const cells: PropertyCell[] = [
    {
      ...block.cells[0],
      areaSqm: 100,
      confidence: 'verified',
      taxAccounts: block.cells[0].taxAccounts.map((a) =>
        a.taxType === 'property' ? { ...a, amountDue: 10000 } : a
      ),
    },
    {
      ...block.cells[1],
      areaSqm: 100,
      confidence: 'partially_verified',
      taxAccounts: block.cells[1].taxAccounts.map((a) =>
        a.taxType === 'property' ? { ...a, amountDue: 20000 } : a
      ),
    },
  ];
  const calc = computeBlockAverageRate(cells);
  assert.equal(calc.sampledCount, 2);
  assert.equal(calc.autoCalculatedRate, 150);
  assert.equal(calc.appliedRate, 150);
  assert.equal(calc.overridden, false);

  const overridden = computeBlockAverageRate(cells, 220, 'Main bazaar frontage uplift');
  assert.equal(overridden.overridden, true);
  assert.equal(overridden.appliedRate, 220);
});

test('mergeCells combines adjacent cells and splitCell divides a cell back', () => {
  const block = subdivideBlock(baseBlockMeta, 2, 2);
  const ids = [block.cells[0].id, block.cells[1].id];
  const merged = mergeCells(block, ids);
  assert.equal(merged.cells.length, 3);
  const targetMerged = merged.cells.find((c) => c.colSpan === 2);
  assert.ok(targetMerged);

  const splitBack = splitCell(merged, targetMerged!.id, 'col');
  assert.equal(splitBack.cells.length, 4);
});

test('RBAC permission helpers enforce ward, tax type, geometry, and sensitive masking', () => {
  const superAdmin: UserSession = { role: 'super_admin', name: 'Commissioner', title: 'Commissioner' };
  const waterOfficer: UserSession = { role: 'dept_officer', name: 'Water Officer', title: 'Jal Sansthan', assignedTaxType: 'water' };
  const wardOfficer: UserSession = { role: 'ward_officer', name: 'Ward Officer', title: 'Aminabad', assignedWardIds: ['w-aminabad'] };
  const surveyor: UserSession = { role: 'field_surveyor', name: 'Surveyor', title: 'Field' };
  const auditor: UserSession = { role: 'auditor', name: 'Auditor', title: 'Audit' };

  assert.equal(canRoleEditTax(superAdmin, 'property'), true);
  assert.equal(canRoleEditTax(waterOfficer, 'water'), true);
  assert.equal(canRoleEditTax(waterOfficer, 'property'), false);
  assert.equal(canRoleViewWard(wardOfficer, 'w-aminabad'), true);
  assert.equal(canRoleViewWard(wardOfficer, 'w-hazratganj'), false);
  assert.equal(canRoleModifyGeometry(surveyor), true);
  assert.equal(canRoleModifyGeometry(auditor), false);

  const sensitiveCell: PropertyCell = {
    ...subdivideBlock(baseBlockMeta, 1, 1).cells[0],
    ownerName: 'Northern Railway Lucknow Division',
    propertyType: 'sensitive',
    sensitiveCategory: 'Railway',
  };
  assert.equal(maskOwnerIfSensitive(sensitiveCell, superAdmin), 'Northern Railway Lucknow Division');
  assert.equal(maskOwnerIfSensitive(sensitiveCell, auditor), 'Northern Railway Lucknow Division');
  assert.equal(maskOwnerIfSensitive(sensitiveCell, surveyor), 'Restricted (Railway)');
});
