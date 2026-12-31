import {
  ALL_TAX_TYPES,
  computeBlockAverageRate,
  subdivideBlock,
} from './taxEngine';
import type {
  AuditEntry,
  Block,
  ColorConfig,
  ConfidenceLevel,
  ExternalAdapterInfo,
  PaymentRecord,
  PropertyType,
  TaxAccount,
  TaxType,
  UserRole,
  UserSession,
  Ward,
} from './types';

export const LUCKNOW_CENTER = { lat: 26.8467, lng: 80.9462 };

export const DEFAULT_COLORS: ColorConfig = {
  paid: '#16A34A',
  partial: '#D97706',
  unpaid: '#DC2626',
  exempt: '#64748B',
  residential: '#38BDF8',
  commercial: '#F59E0B',
  industrial: '#A855F7',
  institutional: '#14B8A6',
  sensitive: '#EC4899',
  patternsEnabled: true,
};

export const ROLE_SESSIONS: Record<UserRole, UserSession> = {
  super_admin: {
    role: 'super_admin',
    name: 'Ananya Srivastava, IAS',
    title: 'Municipal Commissioner Office',
  },
  dept_officer: {
    role: 'dept_officer',
    name: 'Rajesh Tiwari',
    title: 'Executive Engineer · Jal Sansthan (Water)',
    assignedTaxType: 'water',
  },
  ward_officer: {
    role: 'ward_officer',
    name: 'Meenakshi Shukla',
    title: 'Ward Officer · Ward 14 Aminabad',
    assignedWardIds: ['w-aminabad'],
  },
  field_surveyor: {
    role: 'field_surveyor',
    name: 'Amit Verma',
    title: 'Field Verification Surveyor · Mobile App',
  },
  auditor: {
    role: 'auditor',
    name: 'Vikramaditya Rao',
    title: 'Internal CAG / Municipal Auditor',
  },
};

export const INITIAL_WARDS: Ward[] = [
  {
    id: 'w-aminabad',
    wardNumber: 14,
    name: 'Aminabad',
    nameHi: 'अमीनाबाद',
    zone: 'Zone 1 · Old City',
    population: 48200,
    households: 9400,
    center: { lat: 26.8475, lng: 80.9255 },
    isDenseOldCity: true,
    assignedOfficer: 'Meenakshi Shukla',
    boundary: [
      { lat: 26.8548, lng: 80.9182 },
      { lat: 26.8542, lng: 80.9332 },
      { lat: 26.8415, lng: 80.9348 },
      { lat: 26.8398, lng: 80.9212 },
      { lat: 26.8462, lng: 80.9165 },
    ],
  },
  {
    id: 'w-hazratganj',
    wardNumber: 32,
    name: 'Hazratganj',
    nameHi: 'हजरतगंज',
    zone: 'Zone 1 · Central Heritage',
    population: 39600,
    households: 7850,
    center: { lat: 26.8492, lng: 80.9465 },
    isDenseOldCity: false,
    assignedOfficer: 'S. K. Pandey',
    boundary: [
      { lat: 26.8588, lng: 80.9362 },
      { lat: 26.8576, lng: 80.9574 },
      { lat: 26.8418, lng: 80.9562 },
      { lat: 26.8422, lng: 80.9368 },
    ],
  },
  {
    id: 'w-chowk',
    wardNumber: 8,
    name: 'Chowk',
    nameHi: 'चौक',
    zone: 'Zone 2 · Old Lucknow',
    population: 52100,
    households: 10200,
    center: { lat: 26.8662, lng: 80.9082 },
    isDenseOldCity: true,
    assignedOfficer: 'Farhan Siddiqui',
    boundary: [
      { lat: 26.8748, lng: 80.8982 },
      { lat: 26.8736, lng: 80.9178 },
      { lat: 26.8588, lng: 80.9172 },
      { lat: 26.8595, lng: 80.8975 },
    ],
  },
  {
    id: 'w-aliganj',
    wardNumber: 41,
    name: 'Aliganj',
    nameHi: 'अलीगंज',
    zone: 'Zone 3 · North',
    population: 44800,
    households: 9120,
    center: { lat: 26.8855, lng: 80.9445 },
    isDenseOldCity: false,
    assignedOfficer: 'Neha Agarwal',
    boundary: [
      { lat: 26.8955, lng: 80.9322 },
      { lat: 26.8942, lng: 80.9572 },
      { lat: 26.8758, lng: 80.9564 },
      { lat: 26.8768, lng: 80.9334 },
    ],
  },
  {
    id: 'w-gomtinagar',
    wardNumber: 58,
    name: 'Gomti Nagar',
    nameHi: 'गोमती नगर',
    zone: 'Zone 4 · East Planned',
    population: 61500,
    households: 13400,
    center: { lat: 26.8528, lng: 80.9965 },
    isDenseOldCity: false,
    assignedOfficer: 'Prakash Narayan',
    boundary: [
      { lat: 26.8658, lng: 80.9805 },
      { lat: 26.8648, lng: 81.0128 },
      { lat: 26.8398, lng: 81.0112 },
      { lat: 26.8405, lng: 80.9815 },
    ],
  },
];

const OWNERS = [
  'Rameshwar Dayal Gupta',
  'Fatima Begum',
  'Sanjay Mehrotra',
  'Kavita Rastogi',
  'Harish Chandra Sharma',
  'Shabnam Ansari',
  'Dinesh Kumar Bajpai',
  'Sunita Kapoor',
  'Mohammad Tariq',
  'Alok Srivastava',
  'Geeta Mishra',
  'Pradeep Tandon',
  'Nusrat Jahan',
  'Vivek Joshi',
  'Ashok Kumar Yadav',
  'Priya Saxena',
  'Sudhir Malhotra',
  'Kiran Dubey',
  'Salman Qureshi',
  'Manju Dwivedi',
];

function seedTaxAccounts(
  seedIdx: number,
  cellCode: string,
  baseAnnual: number,
  mode: 'paid' | 'partial' | 'unpaid' | 'exempt'
): TaxAccount[] {
  const shares: Record<TaxType, number> = {
    property: 0.44,
    water: 0.16,
    electricity: 0.21,
    road: 0.08,
    land: 0.07,
    other: 0.04,
  };
  return ALL_TAX_TYPES.map((taxType, ti) => {
    if (mode === 'exempt') {
      return {
        taxType,
        amountDue: 0,
        amountPaid: 0,
        dueDate: '2026-03-31',
        lastPaymentDate: null,
        arrears: 0,
        penalty: 0,
        consumerNumber: `${taxType.slice(0, 3).toUpperCase()}-EX-${cellCode}`,
        financialYear: '2025-26',
        paymentHistory: [],
      };
    }

    const amountDue = Math.round(baseAnnual * shares[taxType]);
    const isOld = mode === 'unpaid' && (seedIdx + ti) % 2 === 0;
    const arrears = isOld ? Math.round(amountDue * 0.45) : 0;
    const penalty = isOld ? Math.round(arrears * 0.12) : 0;
    const gross = amountDue + arrears + penalty;

    let amountPaid = 0;
    const history: PaymentRecord[] = [];
    if (mode === 'paid') {
      amountPaid = gross;
      history.push({
        id: `pay-${cellCode}-${taxType}`,
        date: `2026-02-${String(10 + ((seedIdx + ti) % 18)).padStart(2, '0')}`,
        amount: gross,
        mode: ti % 2 === 0 ? 'UPI' : 'BHIM',
        receiptNo: `LMC/25-26/${cellCode}/${ti + 1}`,
        taxType,
      });
    } else if (mode === 'partial' && ti < 3) {
      amountPaid = Math.round(amountDue * 0.6);
      history.push({
        id: `pay-${cellCode}-${taxType}`,
        date: `2026-01-${String(8 + ((seedIdx + ti) % 19)).padStart(2, '0')}`,
        amount: amountPaid,
        mode: 'NetBanking',
        receiptNo: `LMC/25-26/${cellCode}/P${ti + 1}`,
        taxType,
      });
    }

    return {
      taxType,
      amountDue,
      amountPaid,
      dueDate: mode === 'unpaid' ? '2026-07-15' : '2026-03-31',
      lastPaymentDate: history[0]?.date ?? null,
      arrears,
      penalty,
      consumerNumber: `${taxType.slice(0, 3).toUpperCase()}-${100400 + seedIdx * 17 + ti}`,
      financialYear: '2025-26',
      paymentHistory: history,
    };
  });
}

interface BlockSpec {
  id: string;
  wardId: string;
  name: string;
  code: string;
  lat: number;
  lng: number;
  widthMeters: number;
  heightMeters: number;
  rotationDeg: number;
  rows: number;
  cols: number;
  avgRateSqm: number;
  isUnmappedDenseArea: boolean;
  assignedSurveyor: string;
  lastSurveyDate: string;
  pattern: Array<'paid' | 'partial' | 'unpaid' | 'exempt'>;
  types?: PropertyType[];
  confidences?: ConfidenceLevel[];
  sensitiveOverrides?: Record<number, { owner: string; category: string; exemptReason: string }>;
}

function createSeededBlock(spec: BlockSpec, offset: number): Block {
  const base = subdivideBlock(
    {
      id: spec.id,
      wardId: spec.wardId,
      name: spec.name,
      code: spec.code,
      center: { lat: spec.lat, lng: spec.lng },
      widthMeters: spec.widthMeters,
      heightMeters: spec.heightMeters,
      rotationDeg: spec.rotationDeg,
      avgRateSqm: spec.avgRateSqm,
      autoCalculatedRate: spec.avgRateSqm,
      sampledCount: 0,
      confidence: 'partially_verified',
      lastSurveyDate: spec.lastSurveyDate,
      assignedSurveyor: spec.assignedSurveyor,
      isUnmappedDenseArea: spec.isUnmappedDenseArea,
    },
    spec.rows,
    spec.cols
  );

  const cells = base.cells.map((cell, idx) => {
    const mode = spec.pattern[idx % spec.pattern.length];
    const sens = spec.sensitiveOverrides?.[idx];
    const propertyType: PropertyType = sens
      ? 'sensitive'
      : spec.types?.[idx % (spec.types.length || 1)] ?? (idx % 3 === 0 ? 'commercial' : 'residential');
    const confidence: ConfidenceLevel = sens
      ? 'verified'
      : spec.confidences?.[idx % (spec.confidences.length || 1)] ??
        (spec.isUnmappedDenseArea ? (idx % 3 === 0 ? 'verified' : idx % 3 === 1 ? 'partially_verified' : 'estimated') : 'verified');
    const baseAnnual = Math.round(
      cell.areaSqm *
        spec.avgRateSqm *
        (propertyType === 'commercial' ? 1.6 : propertyType === 'industrial' ? 1.9 : 1)
    );
    const cellCode = `${spec.code}-${String(idx + 1).padStart(2, '0')}`;
    const owner = sens ? sens.owner : OWNERS[(offset + idx) % OWNERS.length];

    return {
      ...cell,
      propertyId: confidence === 'estimated' && !sens ? null : `LMC-${cellCode}`,
      ownerName: owner,
      address: `${idx + 12}, ${spec.name}, Lucknow`,
      landmark: spec.name,
      propertyType,
      sensitiveCategory: sens?.category,
      exemptReason: sens?.exemptReason,
      confidence,
      estimatedRate: baseAnnual,
      lastSurveyDate: confidence === 'estimated' ? null : spec.lastSurveyDate,
      households: propertyType === 'commercial' ? 1 : 1 + ((offset + idx) % 3),
      waterConsumerNo: confidence === 'estimated' ? 'Pending' : `JS-LKO-${55200 + offset + idx}`,
      electricityConsumerNo: confidence === 'estimated' ? 'Pending' : `LESA-${884100 + offset + idx}`,
      bhulekhKhataNo: confidence === 'estimated' ? 'Pending' : `KH-${240 + ((offset + idx) % 90)}`,
      documents:
        confidence === 'verified'
          ? ['mutation_deed.pdf', 'field_photo_2026.jpg']
          : confidence === 'partially_verified'
            ? ['electricity_bill.pdf']
            : [],
      taxAccounts: seedTaxAccounts(offset + idx, cellCode, baseAnnual, sens ? 'exempt' : mode),
      surveyLogs:
        confidence === 'estimated'
          ? []
          : [
              {
                id: `srv-${cellCode}`,
                date: spec.lastSurveyDate,
                surveyor: spec.assignedSurveyor,
                note: sens ? 'Exempt/sensitive facility confirmed by Commissioner memo.' : 'Plot boundary and meter ID verified on ground.',
                confidenceAfter: confidence,
              },
            ],
    };
  });

  const calc = computeBlockAverageRate(cells);
  const verifiedRatio = cells.filter((c) => c.confidence === 'verified').length / Math.max(1, cells.length);
  const blockConfidence: ConfidenceLevel =
    verifiedRatio >= 0.7 ? 'verified' : verifiedRatio >= 0.25 ? 'partially_verified' : 'estimated';

  return {
    ...base,
    cells,
    autoCalculatedRate: calc.autoCalculatedRate,
    sampledCount: calc.sampledCount,
    confidence: blockConfidence,
  };
}

const BLOCK_SPECS: BlockSpec[] = [
  // Ward 14: Aminabad (dense old-city unmapped blocks with mixed fills)
  {
    id: 'blk-amn-1',
    wardId: 'w-aminabad',
    name: 'Jhandewala Park Market',
    code: 'AMN-A1',
    lat: 26.8492,
    lng: 80.9234,
    widthMeters: 165,
    heightMeters: 92,
    rotationDeg: 14,
    rows: 2,
    cols: 4,
    avgRateSqm: 145,
    isUnmappedDenseArea: true,
    assignedSurveyor: 'Amit Verma',
    lastSurveyDate: '2026-12-10',
    pattern: ['paid', 'partial', 'unpaid', 'unpaid', 'paid', 'paid', 'partial', 'unpaid'],
    types: ['commercial', 'commercial', 'residential', 'residential'],
    confidences: ['verified', 'partially_verified', 'estimated', 'estimated'],
  },
  {
    id: 'blk-amn-2',
    wardId: 'w-aminabad',
    name: 'Nazirabad Lane Block',
    code: 'AMN-B2',
    lat: 26.8458,
    lng: 80.9285,
    widthMeters: 150,
    heightMeters: 85,
    rotationDeg: -8,
    rows: 2,
    cols: 3,
    avgRateSqm: 120,
    isUnmappedDenseArea: true,
    assignedSurveyor: 'Amit Verma',
    lastSurveyDate: '2026-12-04',
    pattern: ['unpaid', 'unpaid', 'partial', 'paid', 'unpaid', 'partial'],
    types: ['residential', 'commercial', 'residential'],
    confidences: ['estimated', 'estimated', 'partially_verified'],
  },
  {
    id: 'blk-amn-3',
    wardId: 'w-aminabad',
    name: 'Ganga Prasad Road Enclave',
    code: 'AMN-C3',
    lat: 26.8442,
    lng: 80.9222,
    widthMeters: 135,
    heightMeters: 78,
    rotationDeg: 22,
    rows: 2,
    cols: 2,
    avgRateSqm: 110,
    isUnmappedDenseArea: true,
    assignedSurveyor: 'Amit Verma',
    lastSurveyDate: '2026-11-28',
    pattern: ['paid', 'paid', 'unpaid', 'unpaid'],
    types: ['residential', 'residential', 'commercial', 'institutional'],
  },

  // Ward 32: Hazratganj (commercial + institutional + sensitive)
  {
    id: 'blk-hzg-1',
    wardId: 'w-hazratganj',
    name: 'Mahatma Gandhi Marg Plaza',
    code: 'HZG-A1',
    lat: 26.8515,
    lng: 80.9455,
    widthMeters: 190,
    heightMeters: 95,
    rotationDeg: 6,
    rows: 2,
    cols: 3,
    avgRateSqm: 260,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'P. K. Singh',
    lastSurveyDate: '2026-12-18',
    pattern: ['paid', 'paid', 'paid', 'partial', 'paid', 'unpaid'],
    types: ['commercial', 'commercial', 'institutional'],
    confidences: ['verified'],
  },
  {
    id: 'blk-hzg-2',
    wardId: 'w-hazratganj',
    name: 'Vidhan Sabha & Sensitive Belt',
    code: 'HZG-S1',
    lat: 26.8448,
    lng: 80.9468,
    widthMeters: 170,
    heightMeters: 90,
    rotationDeg: 0,
    rows: 2,
    cols: 2,
    avgRateSqm: 220,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'P. K. Singh',
    lastSurveyDate: '2026-12-20',
    pattern: ['exempt', 'paid', 'exempt', 'paid'],
    types: ['institutional', 'institutional'],
    confidences: ['verified'],
    sensitiveOverrides: {
      0: {
        owner: 'State Assembly Secretariat (Vidhan Sabha)',
        category: 'Government / Security',
        exemptReason: 'Statutory State Government Exemption Sec. 177(c)',
      },
      2: {
        owner: 'Northern Railway Lucknow Division Office',
        category: 'Railway',
        exemptReason: 'Union Railway Property Exemption Art. 285',
      },
    },
  },

  // Ward 08: Chowk (congested old-city gullies)
  {
    id: 'blk-chk-1',
    wardId: 'w-chowk',
    name: 'Gol Darwaza Sarafa Block',
    code: 'CHK-A1',
    lat: 26.8672,
    lng: 80.9078,
    widthMeters: 160,
    heightMeters: 90,
    rotationDeg: -16,
    rows: 2,
    cols: 4,
    avgRateSqm: 138,
    isUnmappedDenseArea: true,
    assignedSurveyor: 'Zeeshan Ali',
    lastSurveyDate: '2026-12-08',
    pattern: ['paid', 'partial', 'unpaid', 'unpaid', 'partial', 'unpaid', 'unpaid', 'paid'],
    types: ['commercial', 'residential', 'commercial', 'residential'],
    confidences: ['estimated', 'partially_verified', 'estimated', 'verified'],
  },
  {
    id: 'blk-chk-2',
    wardId: 'w-chowk',
    name: 'Medical College Precinct (KGMU)',
    code: 'CHK-S1',
    lat: 26.8628,
    lng: 80.9125,
    widthMeters: 140,
    heightMeters: 78,
    rotationDeg: 4,
    rows: 1,
    cols: 3,
    avgRateSqm: 160,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'Zeeshan Ali',
    lastSurveyDate: '2026-12-15',
    pattern: ['exempt', 'paid', 'partial'],
    types: ['institutional', 'commercial'],
    confidences: ['verified'],
    sensitiveOverrides: {
      0: {
        owner: 'King George’s Medical University (KGMU)',
        category: 'Public Hospital',
        exemptReason: 'Public Healthcare Institution Exemption',
      },
    },
  },

  // Ward 41: Aliganj (mixed residential)
  {
    id: 'blk-alg-1',
    wardId: 'w-aliganj',
    name: 'Sector H Residential Pocket',
    code: 'ALG-H1',
    lat: 26.8868,
    lng: 80.9432,
    widthMeters: 185,
    heightMeters: 100,
    rotationDeg: 2,
    rows: 2,
    cols: 4,
    avgRateSqm: 135,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'K. D. Tripathi',
    lastSurveyDate: '2026-12-14',
    pattern: ['paid', 'paid', 'partial', 'paid', 'paid', 'unpaid', 'partial', 'paid'],
    types: ['residential', 'residential', 'commercial', 'residential'],
    confidences: ['verified', 'verified', 'partially_verified', 'verified'],
  },
  {
    id: 'blk-alg-2',
    wardId: 'w-aliganj',
    name: 'Kapoorthala Light Industrial Bay',
    code: 'ALG-I2',
    lat: 26.8812,
    lng: 80.9498,
    widthMeters: 150,
    heightMeters: 80,
    rotationDeg: -4,
    rows: 2,
    cols: 2,
    avgRateSqm: 180,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'K. D. Tripathi',
    lastSurveyDate: '2026-12-09',
    pattern: ['paid', 'partial', 'unpaid', 'paid'],
    types: ['industrial', 'commercial'],
    confidences: ['verified'],
  },

  // Ward 58: Gomti Nagar (planned high-collection zone)
  {
    id: 'blk-gmt-1',
    wardId: 'w-gomtinagar',
    name: 'Vibhuti Khand Commercial Spine',
    code: 'GMT-V1',
    lat: 26.8572,
    lng: 80.9968,
    widthMeters: 210,
    heightMeters: 105,
    rotationDeg: 0,
    rows: 2,
    cols: 4,
    avgRateSqm: 245,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'Nitin Mishra',
    lastSurveyDate: '2026-12-22',
    pattern: ['paid', 'paid', 'paid', 'paid', 'paid', 'partial', 'paid', 'paid'],
    types: ['commercial', 'commercial', 'institutional', 'residential'],
    confidences: ['verified'],
  },
  {
    id: 'blk-gmt-2',
    wardId: 'w-gomtinagar',
    name: 'Gomti Nagar Extension Sector 4',
    code: 'GMT-E4',
    lat: 26.8465,
    lng: 80.9942,
    widthMeters: 180,
    heightMeters: 92,
    rotationDeg: 5,
    rows: 2,
    cols: 3,
    avgRateSqm: 175,
    isUnmappedDenseArea: false,
    assignedSurveyor: 'Nitin Mishra',
    lastSurveyDate: '2026-12-19',
    pattern: ['paid', 'paid', 'partial', 'paid', 'paid', 'unpaid'],
    types: ['residential', 'residential', 'institutional'],
    confidences: ['verified'],
  },
];

export const INITIAL_BLOCKS: Block[] = BLOCK_SPECS.map((spec, i) =>
  createSeededBlock(spec, i * 7 + 3)
);

export const INITIAL_AUDIT_LOG: AuditEntry[] = [
  {
    id: 'aud-1',
    timestamp: '2026-12-28T09:14:00+05:30',
    actor: 'Ananya Srivastava, IAS',
    role: 'super_admin',
    action: 'login',
    target: 'KarSetu Web Console',
    detail: 'Authenticated via MFA (Municipal Commissioner SSO).',
  },
  {
    id: 'aud-2',
    timestamp: '2026-12-28T09:28:00+05:30',
    actor: 'Amit Verma',
    role: 'field_surveyor',
    action: 'subdivide',
    target: 'AMN-A1 (Jhandewala Park Market)',
    detail: 'Subdivided dense block into 2x4 estimated grid cells (165m × 92m, 14°).',
  },
  {
    id: 'aud-3',
    timestamp: '2026-12-28T09:42:00+05:30',
    actor: 'Rajesh Tiwari',
    role: 'dept_officer',
    action: 'reminder',
    target: 'Ward 14 · 6 overdue accounts',
    detail: 'Queued bilingual SMS/WhatsApp water tax reminder batch.',
  },
  {
    id: 'aud-4',
    timestamp: '2026-12-28T10:05:00+05:30',
    actor: 'Vikramaditya Rao',
    role: 'auditor',
    action: 'view',
    target: 'HZG-S1 (Vidhan Sabha & Sensitive Belt)',
    detail: 'Reviewed statutory exemption documentation under Sec. 177(c).',
  },
];

export const EXTERNAL_ADAPTERS: ExternalAdapterInfo[] = [
  {
    id: 'adp-lmc',
    name: 'LMC Property Tax Core DB',
    department: 'Lucknow Municipal Corporation',
    protocol: 'REST / OAuth2 (Mock Adapter)',
    status: 'connected_mock',
    lastSync: '2026-12-28 08:30 IST',
    recordsSynced: 486200,
  },
  {
    id: 'adp-js',
    name: 'Jal Sansthan Billing Engine',
    department: 'Water & Sewerage',
    protocol: 'SFTP + JSON Webhook (Mock)',
    status: 'connected_mock',
    lastSync: '2026-12-28 07:45 IST',
    recordsSynced: 312450,
  },
  {
    id: 'adp-lesa',
    name: 'LESA / UPPCL Electricity API',
    department: 'Energy / Power',
    protocol: 'Mutual TLS API (Mock)',
    status: 'sandbox',
    lastSync: '2026-12-27 23:10 IST',
    recordsSynced: 594120,
  },
  {
    id: 'adp-bhulekh',
    name: 'UP Bhulekh Land Records',
    department: 'Revenue Department',
    protocol: 'NIC e-District Adapter (Mock)',
    status: 'sandbox',
    lastSync: '2026-12-27 18:00 IST',
    recordsSynced: 142890,
  },
  {
    id: 'adp-upi',
    name: 'UPI / BHIM / Card Gateway',
    department: 'Payment Reconciliation',
    protocol: 'NPCI Bharat BillPay (Mock)',
    status: 'connected_mock',
    lastSync: '2026-12-28 10:12 IST',
    recordsSynced: 18422,
  },
];

export const MONTHLY_TREND = [
  { month: 'Apr', collectedCr: 14.2, targetCr: 16.0 },
  { month: 'May', collectedCr: 16.8, targetCr: 17.5 },
  { month: 'Jun', collectedCr: 19.4, targetCr: 19.0 },
  { month: 'Jul', collectedCr: 22.1, targetCr: 21.0 },
  { month: 'Aug', collectedCr: 18.7, targetCr: 22.0 },
  { month: 'Sep', collectedCr: 24.5, targetCr: 23.0 },
  { month: 'Oct', collectedCr: 27.8, targetCr: 25.0 },
  { month: 'Nov', collectedCr: 29.2, targetCr: 26.5 },
  { month: 'Dec', collectedCr: 31.6, targetCr: 28.0 },
];

export const FORECAST_MONTHS = [
  { month: 'Jan 27', projectedCr: 34.0 },
  { month: 'Feb 27', projectedCr: 38.5 },
  { month: 'Mar 27', projectedCr: 44.2 },
];
