// CIN (Corporate Identity Number) decoder.
// Format (21 chars): L/U + 5-digit industry code + 2-letter state code +
// 4-digit incorporation year + ownership code (PTC/PLC/…) + 6-digit reg. number.
// Example: U91543WB1991PTC100411
//   U        Unlisted
//   91543    Industry classification (NIC) code
//   WB       West Bengal (state of ROC registration)
//   1991     Year of incorporation
//   PTC      Private company (PTC = Private, PLC = Public limited)
//   100411   Registration number

const STATE_CODES = {
  AP: 'Andhra Pradesh', DL: 'Delhi', GJ: 'Gujarat', KA: 'Karnataka', KL: 'Kerala',
  MH: 'Maharashtra', RJ: 'Rajasthan', TG: 'Telangana', TN: 'Tamil Nadu', UP: 'Uttar Pradesh',
  WB: 'West Bengal', TS: 'Telangana',
};

const OWNERSHIP = {
  PTC: { label: 'Private company', short: 'Private' },
  PLC: { label: 'Public limited company', short: 'Public' },
  ULC: { label: 'Unlimited company', short: 'Unlimited' },
  OPC: { label: 'One Person Company', short: 'OPC' },
  NPL: { label: 'Section 8 (non-profit) company', short: 'Section 8' },
  FLC: { label: 'Foreign company', short: 'Foreign' },
  GTC: { label: 'Government company', short: 'Government' },
};

// NIC division (first 2 digits of the 5-digit industry code) → plain-language sector.
const NIC_DIVISIONS = {
  '01': 'Agriculture & allied activities',
  '02': 'Forestry & logging',
  '03': 'Fishing',
  '05': 'Mining of coal & lignite',
  '06': 'Extraction of crude petroleum & natural gas',
  '07': 'Mining of metal ores',
  '08': 'Other mining & quarrying',
  '09': 'Mining support services',
  '10': 'Manufacture of food products',
  '11': 'Manufacture of beverages',
  '13': 'Manufacture of textiles',
  '14': 'Manufacture of wearing apparel',
  '15': 'Manufacture of leather products',
  '16': 'Wood products & cork (excl. furniture)',
  '17': 'Paper & paper products',
  '18': 'Printing & recorded media',
  '19': 'Coke & refined petroleum',
  '20': 'Chemicals & chemical products',
  '21': 'Basic pharmaceutical products',
  '22': 'Rubber & plastics products',
  '23': 'Other non-metallic mineral products',
  '24': 'Basic metals',
  '25': 'Fabricated metal products',
  '26': 'Computer & electronic products',
  '27': 'Electrical equipment',
  '28': 'Machinery & equipment n.e.c.',
  '29': 'Motor vehicles & trailers',
  '30': 'Other transport equipment',
  '31': 'Furniture',
  '32': 'Other manufacturing',
  '33': 'Repair & installation of machinery',
  '35': 'Electricity, gas, steam & air-conditioning',
  '36': 'Water collection & treatment',
  '37': 'Sewerage',
  '38': 'Waste collection & disposal',
  '41': 'Construction of buildings',
  '42': 'Civil engineering',
  '43': 'Specialised construction',
  '45': 'Wholesale & retail trade; motor vehicle repair',
  '46': 'Wholesale trade',
  '47': 'Retail trade',
  '49': 'Land transport',
  '50': 'Water transport',
  '51': 'Air transport',
  '52': 'Warehousing & transport support',
  '53': 'Postal & courier activities',
  '55': 'Accommodation',
  '56': 'Food & beverage service activities',
  '58': 'Publishing',
  '59': 'Film, video & TV production',
  '60': 'Programming & broadcasting',
  '61': 'Telecommunications',
  '62': 'Computer programming & consultancy',
  '63': 'Information services',
  '64': 'Financial services (excl. insurance)',
  '65': 'Insurance & pension funding',
  '66': 'Activities auxiliary to financial services',
  '68': 'Real estate',
  '69': 'Legal & accounting activities',
  '70': 'Head offices; management consultancy',
  '71': 'Architecture & engineering; technical testing',
  '72': 'Scientific research & development',
  '73': 'Advertising & market research',
  '74': 'Other professional, scientific & technical',
  '75': 'Veterinary activities',
  '77': 'Rental & leasing',
  '78': 'Employment activities',
  '79': 'Travel agency & tour operator services',
  '80': 'Security & investigation',
  '81': 'Services to buildings & landscape',
  '82': 'Office administrative & support',
  '84': 'Public administration & defence',
  '85': 'Education',
  '86': 'Human health activities',
  '87': 'Residential care',
  '88': 'Social work without accommodation',
  '90': 'Creative, arts & entertainment',
  '91': 'Libraries, archives, museums & cultural',
  '92': 'Gambling & betting',
  '93': 'Sports, amusement & recreation',
  '94': 'Activities of membership organisations',
  '95': 'Repair of computers & personal goods',
  '96': 'Other personal service activities',
  '97': 'Activities of households as employers',
  '98': 'Undifferentiated goods & services of private households',
  '99': 'Activities of extraterritorial organisations',
  // Codes present in the dataset but not in earlier NIC standard tables
  '12': 'Manufacture of tobacco products',
  '34': 'Manufacture of motor vehicles (legacy code)',
  '39': 'Remediation & other waste management',
  '40': 'Electricity & gas supply (legacy code)',
  '44': 'Sale of motor vehicles & parts (legacy code)',
  '48': 'Retail trade in specialised stores (legacy code)',
  '54': 'Other passenger land transport (legacy code)',
  '57': 'Retail trade of ICT equipment (legacy code)',
  '67': 'Activities auxiliary to insurance (legacy code)',
  '76': 'Manufacture of non-ferrous metals (legacy code)',
  '83': 'Real estate activities (legacy code)',
  '89': 'Other residential care (legacy code)',
};

export function parseCin(cin) {
  const c = (cin || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 21) return null;
  const listing = c[0];
  const industryCode = c.slice(1, 6);
  const stateCode = c.slice(6, 8);
  const year = c.slice(8, 12);
  const ownershipCode = c.slice(12, 15);
  const regNumber = c.slice(15, 21);
  const division = industryCode.slice(0, 2);
  return {
    raw: c,
    segments: [
      { value: listing, label: 'Listing', detail: listing === 'L' ? 'Listed on a stock exchange' : listing === 'U' ? 'Unlisted' : '—' },
      { value: industryCode, label: 'Industry (NIC)', detail: NIC_DIVISIONS[division] || 'Industry classification code' },
      { value: stateCode, label: 'State of registration', detail: STATE_CODES[stateCode] || 'State code' },
      { value: year, label: 'Incorporated', detail: `Registered in ${year}` },
      { value: ownershipCode, label: 'Ownership', detail: (OWNERSHIP[ownershipCode] || {}).label || 'Company type' },
      { value: regNumber, label: 'Registration no.', detail: 'Sequential number at the ROC' },
    ],
    listingLabel: listing === 'L' ? 'Listed' : 'Unlisted',
    industryCode,
    sector: NIC_DIVISIONS[division] || null,
    stateCode,
    stateName: STATE_CODES[stateCode] || null,
    year,
    ownershipCode,
    ownershipLabel: (OWNERSHIP[ownershipCode] || {}).label || ownershipCode,
    ownershipShort: (OWNERSHIP[ownershipCode] || {}).short || ownershipCode,
    regNumber,
  };
}

// Human status explanation for professionals (plain language, not colour alone).
export const STATUS_INFO = {
  Active: {
    label: 'Active',
    meaning: 'The company is registered and has not been struck off, amalgamated, or wound up.',
    action: 'Verify filing compliance independently — Active status alone does not confirm that filings are current.',
  },
  Amalgamated: {
    label: 'Amalgamated',
    meaning: 'The company has merged into another company under a scheme of arrangement.',
    action: 'Check the transferee company before contracting or paying.',
  },
  'Strike Off': {
    label: 'Strike Off',
    meaning: 'The Registrar has removed the company from the register (e.g. for prolonged non-filing).',
    action: 'It cannot transact as a company; restoration is possible within statutory limits.',
  },
  'Under Liquidation': {
    label: 'Under Liquidation',
    meaning: 'The company is being wound up; its assets are administered by a liquidator.',
    action: 'Direct claims to the liquidator — not the company.',
  },
};

export function ageYears(incorporatedIso, now = new Date()) {
  if (!incorporatedIso) return null;
  const d = new Date(incorporatedIso + 'T00:00:00');
  if (isNaN(d)) return null;
  let years = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) years -= 1;
  return Math.max(years, 0);
}
