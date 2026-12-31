import type { Language, PropertyType, PaymentStatus, TaxType, UserRole, ConfidenceLevel } from './types';

export const TAX_TYPE_LABELS: Record<TaxType, Record<Language, string>> = {
  property: { en: 'Property Tax', hi: 'संपत्ति कर' },
  water: { en: 'Water Tax', hi: 'जल कर' },
  electricity: { en: 'Electricity Tax', hi: 'विद्युत कर' },
  road: { en: 'Road Tax', hi: 'सड़क कर' },
  land: { en: 'Land Revenue', hi: 'भूमि राजस्व' },
  other: { en: 'Other / Cess', hi: 'अन्य / उपकर' },
};

export const PROPERTY_TYPE_LABELS: Record<PropertyType, Record<Language, string>> = {
  residential: { en: 'Residential', hi: 'आवासीय' },
  commercial: { en: 'Commercial', hi: 'वाणिज्यिक' },
  industrial: { en: 'Industrial', hi: 'औद्योगिक' },
  institutional: { en: 'Institutional / Govt', hi: 'संस्थागत / सरकारी' },
  sensitive: { en: 'Special / Exempt / Sensitive', hi: 'विशेष / छूट प्राप्त / संवेदनशील' },
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, Record<Language, string>> = {
  paid: { en: 'Fully Paid', hi: 'पूर्ण भुगतान' },
  partial: { en: 'Partially Paid', hi: 'आंशिक भुगतान' },
  unpaid: { en: 'Unpaid', hi: 'अवैतनिक' },
  exempt: { en: 'Exempt', hi: 'कर मुक्त' },
};

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, Record<Language, string>> = {
  estimated: { en: 'Estimated', hi: 'अनुमानित' },
  partially_verified: { en: 'Partially Verified', hi: 'आंशिक सत्यापित' },
  verified: { en: 'Verified', hi: 'सत्यापित' },
};

export const ROLE_LABELS: Record<UserRole, Record<Language, string>> = {
  super_admin: { en: 'Super Admin (Commissioner)', hi: 'सुपर एडमिन (आयुक्त)' },
  dept_officer: { en: 'Dept Officer (Water Tax)', hi: 'विभागीय अधिकारी (जल कर)' },
  ward_officer: { en: 'Ward Officer (Aminabad)', hi: 'वार्ड अधिकारी (अमीनाबाद)' },
  field_surveyor: { en: 'Field Surveyor (Mobile)', hi: 'फील्ड सर्वेयर' },
  auditor: { en: 'Read-only Auditor', hi: 'लेखा परीक्षक (केवल पठन)' },
};

export const UI_COPY: Record<string, Record<Language, string>> = {
  appName: { en: 'KarSetu', hi: 'करसेतु' },
  citySub: { en: 'Lucknow Municipal Tax Map', hi: 'लखनऊ नगर कर मानचित्र' },
  tabMap: { en: 'Map', hi: 'मानचित्र' },
  tabDashboard: { en: 'Dashboard', hi: 'डैशबोर्ड' },
  tabProperties: { en: 'Properties', hi: 'संपत्तियां' },
  tabImport: { en: 'Bulk Import', hi: 'डेटा आयात' },
  tabAudit: { en: 'Audit Log', hi: 'ऑडिट लॉग' },
  tabSpecs: { en: 'Specs & API', hi: 'आर्किटेक्चर और API' },
  drawBlock: { en: 'Draw Block', hi: 'ब्लॉक बनाएं' },
  cancelDraw: { en: 'Exit Draw', hi: 'ड्रॉ बंद करें' },
  searchPlaceholder: { en: 'Owner, property ID, consumer no, landmark...', hi: 'स्वामी, आईडी, उपभोक्ता सं., स्थल...' },
  legend: { en: 'Legend', hi: 'संकेत सूची' },
  demand: { en: 'Demand', hi: 'मांग' },
  collected: { en: 'Collected', hi: 'संग्रहित' },
  outstanding: { en: 'Outstanding', hi: 'बकाया' },
  efficiency: { en: 'Efficiency', hi: 'दक्षता' },
  openDetails: { en: 'Open details', hi: 'विवरण खोलें' },
  sendReminder: { en: 'Send reminder', hi: 'रिमाइंडर भेजें' },
  generateNotice: { en: 'Generate notice', hi: 'नोटिस बनाएं' },
  exportCsv: { en: 'Export CSV', hi: 'CSV निर्यात' },
  assignVisit: { en: 'Assign field visit', hi: 'फील्ड विज़िट सौंपें' },
  paymentView: { en: 'Payment Status', hi: 'भुगतान स्थिति' },
  propertyView: { en: 'Property Type', hi: 'संपत्ति प्रकार' },
  taxView: { en: 'Tax Type', hi: 'कर प्रकार' },
  combinedView: { en: 'Combined', hi: 'संयुक्त' },
  heatmap: { en: 'Dues Heatmap', hi: 'बकाया हीटमैप' },
  settings: { en: 'Colors', hi: 'रंग' },
  backHome: { en: 'Back to site', hi: 'वेबसाइट पर लौटें' },
  offlineQueue: { en: 'Offline sync ready', hi: 'ऑफ़लाइन सिंक तैयार' },
  allWards: { en: 'All Wards', hi: 'सभी वार्ड' },
  allTaxes: { en: 'All Taxes', hi: 'सभी कर' },
  allTypes: { en: 'All Types', hi: 'सभी प्रकार' },
  allStatus: { en: 'All Statuses', hi: 'सभी स्थितियाँ' },
  resetFilters: { en: 'Reset filters', hi: 'फ़िल्टर रीसेट' },
};

export function t(key: string, lang: Language): string {
  return UI_COPY[key]?.[lang] ?? key;
}

export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCompactINR(amount: number): string {
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(2)} Cr`;
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(2)} L`;
  if (amount >= 1e3) return `₹${(amount / 1e3).toFixed(1)}k`;
  return `₹${Math.round(amount)}`;
}
