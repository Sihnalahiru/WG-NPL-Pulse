import type {
  HistoricalMonthDataset,
  HistoricalOfficerMonthMetrics,
  OfficerDepartment,
  OfficerProfileMetadata,
} from '../types/recovery';

/**
 * Authoritative WG Branch Officer Roster & Employment Timeline.
 * Resigned officers (`sandaruhi`, `shashinidi`) remain visible in every historical month
 * where they actively held a portfolio (Apr-Sep 2026), tagged clearly as Resigned/Former
 * from Oct 2026 onward so historical reporting stays accurate without distorting current active totals.
 */
export const WG_OFFICER_PROFILES: OfficerProfileMetadata[] = [
  {
    officer: 'madusankal',
    department: 'Recoveries',
    defaultRole: 'RO',
    employmentStatus: 'active',
  },
  {
    officer: 'shadeeshan',
    department: 'Recoveries',
    defaultRole: 'RO',
    employmentStatus: 'active',
  },
  {
    officer: 'sandaruhi',
    department: 'Recoveries',
    defaultRole: 'RO',
    employmentStatus: 'resigned',
    activeThroughMonth: '2026-09',
    note: 'Resigned after Sep 2026 — Recoveries portfolio transitioned Oct 2026',
  },
  {
    officer: 'vishmikav',
    department: 'Recoveries',
    defaultRole: 'RO',
    employmentStatus: 'resigned',
    activeThroughMonth: '2026-05',
    note: 'Appeared in Apr–May 2026 Not-Paid snapshot',
  },
  {
    officer: 'madurangab',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'rameshl',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'shashinidi',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'resigned',
    activeThroughMonth: '2026-09',
    note: 'Resigned after Sep 2026 — Credit portfolio transitioned Oct 2026',
  },
  {
    officer: 'ravishanw',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'chamaranu',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
    note: 'Appeared in Apr–May 2026 Not-Paid snapshot',
  },
  {
    officer: 'kavishkat',
    department: 'Micro Finance',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'shanukama',
    department: 'Micro Finance',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'darshikasa',
    department: 'Micro Finance',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'mihirangah',
    department: 'Micro Finance',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
  {
    officer: 'kavidik',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
    joinedMonth: '2026-11',
    note: 'Active in Nov 2026 MO portfolio',
  },
  {
    officer: 'manahara',
    department: 'Credit',
    defaultRole: 'MO',
    employmentStatus: 'active',
  },
];

const PROFILE_MAP = new Map<string, OfficerProfileMetadata>(
  WG_OFFICER_PROFILES.map((p) => [p.officer.toLowerCase(), p]),
);

export function getOfficerProfile(officerName: string): OfficerProfileMetadata {
  const clean = (officerName || '').trim().toLowerCase();
  const hit = PROFILE_MAP.get(clean);
  if (hit) return hit;
  return {
    officer: officerName.trim() || 'Unknown',
    department: 'Other',
    defaultRole: 'MO',
    employmentStatus: 'active',
  };
}

export function isOfficerActiveInMonth(
  profile: OfficerProfileMetadata,
  monthKey: string,
): boolean {
  if (profile.joinedMonth && monthKey < profile.joinedMonth) return false;
  if (
    profile.employmentStatus === 'resigned' &&
    profile.activeThroughMonth &&
    monthKey > profile.activeThroughMonth
  ) {
    return false;
  }
  return true;
}

type RawMonthSeed = {
  monthKey: string;
  label: string;
  ratio90?: Record<string, [number, number, number?, string?]>; // [total, below1, rawPct?, anomalyNote?]
  debtor?: Record<string, [number, number, number?]>; // [op, close, ratioPct?]
  npl?: Record<string, [number, number, number?]>; // [op, close, ratioPct?]
  below3?: Record<string, [number, number]>; // [dueBudget, collected]
  disbursement?: Record<string, [number, number, number, number, number, number]>; // [cases, finAmt, mb, fb, tw, other]
  above2?: Record<string, [number, number?]>; // [closing2Plus, target?]
  fullPaid?: Record<string, [number, number, string?]>; // [totalMo, fullPaidCount, anomalyNote?]
  notPaid?: Record<string, [number, number, number]>; // [thisMonthNP, totalNP, collected]
};

const APRIL_TO_OCTOBER_SEEDS: RawMonthSeed[] = [
  {
    monthKey: '2026-04',
    label: 'Apr 2026',
    ratio90: {
      madusankal: [438, 328],
      kavishkat: [61, 49],
      shadeeshan: [375, 322],
      madurangab: [133, 102],
      shanukama: [91, 71],
      darshikasa: [46, 45],
      rameshl: [83, 69],
    },
    debtor: {
      sandaruhi: [2694465.61, 3190240.6, 3],
      madurangab: [1358423.11, 1925082.97, 4],
      shadeeshan: [2607220.19, 3705086.49, 3],
      kavishkat: [334813.67, 735762.41, 4],
      rameshl: [886366.2, 1080129.2, 3],
      shanukama: [935766.58, 1203272.16, 4],
      darshikasa: [16646.0, 75902.06, 1],
      shashinidi: [33195.91, 163354.73, 3],
      madusankal: [8937792.5, 10870777.64, 10],
    },
    npl: {
      madurangab: [794445.68, 1354337.52, 3],
      shanukama: [1068881.98, 2319028.62, 8],
      rameshl: [364119.37, 2225028.22, 7],
      shashinidi: [0, 0, 0],
      kavishkat: [198712.19, 198712.19, 1],
      darshikasa: [0, 0, 0],
      shadeeshan: [4449944.53, 4733830.27, 4],
      madusankal: [12768958.25, 13195798.2, 12],
      sandaruhi: [2212112.57, 2073221.13, 2],
    },
    below3: {
      shadeeshan: [7104272.0, 5721243.07],
      madurangab: [2609747.0, 1964666.63],
      rameshl: [1908514.0, 1501983.17],
      darshikasa: [822058.0, 600046.28],
      shanukama: [1645067.0, 1398522.85],
      kavishkat: [1161949.0, 665498.64],
      madusankal: [7666583.32, 5296495.31],
    },
    above2: {
      rameshl: [11],
      madurangab: [20],
      shanukama: [14],
      darshikasa: [0],
      mihirangah: [2],
      kavishkat: [8],
      madusankal: [40],
      shadeeshan: [18],
    },
    notPaid: {
      madusankal: [136, 176, 283],
      sandaruhi: [77, 91, 317],
      vishmikav: [86, 94, 284],
      shadeeshan: [70, 85, 301],
      madurangab: [25, 41, 95],
      shanukama: [10, 21, 70],
      rameshl: [12, 29, 57],
      chamaranu: [11, 24, 37],
      kavishkat: [14, 27, 34],
      darshikasa: [5, 9, 37],
      shashinidi: [5, 6, 12],
      mihirangah: [2, 2, 0],
    },
  },
  {
    monthKey: '2026-05',
    label: 'May 2026',
    ratio90: {
      madusankal: [341, 282],
      kavishkat: [73, 55],
      shadeeshan: [351, 296],
      madurangab: [162, 128],
      shanukama: [112, 88],
      darshikasa: [57, 55],
      rameshl: [91, 73],
    },
    debtor: {
      sandaruhi: [3236195.46, 3813693.53, 4],
      madurangab: [1925082.97, 2122681.17, 4],
      shadeeshan: [2636867.87, 3233714.23, 3],
      kavishkat: [735762.41, 903878.8, 4],
      rameshl: [1080129.2, 1392028.9, 4],
      shanukama: [1203272.16, 1613432.59, 5],
      darshikasa: [75902.06, 115193.6, 1],
      shashinidi: [163354.73, 269813.18, 4],
      madusankal: [4506733.21, 4639307.89, 5],
    },
    npl: {
      madurangab: [1354337.52, 1972723.02, 4],
      shanukama: [2319028.62, 2908924.03, 8],
      rameshl: [2225028.22, 2388761.75, 7],
      shashinidi: [0, 0, 0],
      kavishkat: [198712.19, 596620.09, 2],
      darshikasa: [0, 0, 0],
      shadeeshan: [3433317.22, 3089010.06, 3],
      madusankal: [5612135.1, 4642908.31, 5],
      sandaruhi: [2243298.4, 2159586.17, 2],
    },
    below3: {
      shadeeshan: [6881963.0, 6017937.64],
      madurangab: [3082820.0, 2747694.89],
      rameshl: [2038383.0, 1593423.29],
      darshikasa: [1072529.0, 870468.15],
      shanukama: [2017059.0, 1589301.48],
      kavishkat: [1438911.0, 1160404.81],
      madusankal: [6996971.0, 5951470.45],
    },
    disbursement: {
      madurangab: [42, 12555908.0, 11, 26, 5, 0],
      darshikasa: [15, 4497910.0, 1, 13, 1, 0],
      kavishkat: [17, 6591100.0, 0, 14, 3, 0],
      shanukama: [21, 5654356.0, 2, 17, 2, 0],
      rameshl: [28, 16845442.0, 3, 16, 6, 3],
    },
    above2: {
      rameshl: [12],
      madurangab: [20],
      shanukama: [16],
      darshikasa: [2],
      mihirangah: [1],
      kavishkat: [10],
      madusankal: [29],
      shadeeshan: [24],
    },
    fullPaid: {
      kavishkat: [89, 50],
      shanukama: [132, 80],
      madurangab: [203, 132],
      darshikasa: [98, 68],
      rameshl: [117, 85],
      madusankal: [344, 240],
      shadeeshan: [357, 254],
    },
    notPaid: {
      sandaruhi: [273, 343, 46],
      vishmikav: [246, 314, 49],
      shadeeshan: [261, 327, 48],
      madurangab: [91, 148, 18],
      rameshl: [50, 82, 13],
      chamaranu: [35, 64, 6],
      kavishkat: [32, 67, 7],
      darshikasa: [36, 52, 8],
      mihirangah: [0, 2, 0],
    },
  },
  {
    monthKey: '2026-06',
    label: 'Jun 2026',
    ratio90: {
      madusankal: [325, 268],
      kavishkat: [88, 67],
      shadeeshan: [344, 281],
      madurangab: [200, 163],
      shanukama: [131, 103],
      darshikasa: [97, 93],
      rameshl: [115, 95],
    },
    debtor: {
      sandaruhi: [3879029.13, 3955077.8, 5],
      madurangab: [2122135.3, 2678054.75, 4],
      shadeeshan: [3288922.44, 3513970.07, 4],
      kavishkat: [903878.8, 1238998.38, 4],
      rameshl: [1401577.6, 1713208.56, 4],
      shanukama: [1613432.59, 2030024.49, 5],
      darshikasa: [154851.5, 371100.06, 1],
      shashinidi: [371701.15, 608864.01, 3],
      madusankal: [4669312.43, 4591428.29, 5],
    },
    npl: {
      madurangab: [1972723.02, 2951451.37, 5],
      shanukama: [2908924.03, 4303855.29, 11],
      rameshl: [2388761.75, 4202411.81, 9],
      shashinidi: [0, 224260.48, 1],
      kavishkat: [596620.09, 1049028.24, 4],
      darshikasa: [0, 0, 0],
      shadeeshan: [3150579.55, 4408655.93, 5],
      madusankal: [4897611.63, 5429896.63, 6],
      sandaruhi: [2222271.16, 2348734.14, 3],
    },
    below3: {
      shadeeshan: [6512618.0, 6051270.68],
      madurangab: [3812466.0, 3079430.65],
      rameshl: [2605256.0, 2384158.89],
      darshikasa: [1723163.0, 1412161.31],
      shanukama: [2291119.0, 1928734.56],
      kavishkat: [1715910.0, 1273213.82],
      madusankal: [6505013.0, 5984045.8],
    },
    disbursement: {
      madurangab: [34, 9345750.0, 3, 26, 6, 0],
      darshikasa: [18, 5045560.0, 1, 16, 1, 0],
      kavishkat: [15, 5184230.0, 0, 13, 2, 0],
      shanukama: [26, 7193005.0, 3, 19, 4, 0],
      rameshl: [22, 9121037.0, 1, 14, 5, 2],
    },
    above2: {
      rameshl: [12],
      madurangab: [19],
      shanukama: [17],
      darshikasa: [1],
      mihirangah: [2],
      kavishkat: [12],
      madusankal: [22],
      shadeeshan: [22],
    },
  },
  {
    monthKey: '2026-07',
    label: 'Jul 2026',
    ratio90: {
      madusankal: [330, 246],
      kavishkat: [94, 77],
      shadeeshan: [352, 276],
      madurangab: [199, 174],
      shanukama: [139, 125],
      darshikasa: [113, 104],
      rameshl: [116, 106],
    },
    debtor: {
      sandaruhi: [5865468.22, 4348763.82, 5],
      madurangab: [1314080.57, 1461291.75, 2],
      shadeeshan: [4525630.76, 4447283.74, 4],
      kavishkat: [882052.03, 984039.59, 3],
      rameshl: [737970.34, 806368.69, 2],
      shanukama: [667043.45, 867869.61, 2],
      darshikasa: [355443.34, 455586.33, 2],
      shashinidi: [559561.97, 444000.63, 2],
      madusankal: [7245408.59, 7088335.97, 8],
    },
    npl: {
      madurangab: [0, 970056.64, 2],
      shanukama: [0, 0, 0],
      rameshl: [1813650.06, 987243.84, 2],
      shashinidi: [0, 570516.64, 3],
      kavishkat: [0, 954542.54, 3],
      darshikasa: [0, 0, 0],
      shadeeshan: [5374805.22, 6144486.85, 6],
      madusankal: [12964633.14, 11184065.41, 12],
      sandaruhi: [8349578.39, 7559897.45, 9],
    },
    below3: {
      shadeeshan: [6842532.0, 6248055.71],
      madurangab: [3971783.0, 3608522.35],
      rameshl: [2752963.0, 2600839.79],
      darshikasa: [1992276.0, 1742845.9],
      shanukama: [2526665.0, 2243442.87],
      kavishkat: [1881405.0, 1683975.93],
      madusankal: [6165949.0, 5481320.82],
    },
    disbursement: {
      madurangab: [37, 11885920.0, 5, 25, 7, 0],
      darshikasa: [13, 4177810.0, 1, 9, 3, 0],
      kavishkat: [11, 3053170.0, 0, 11, 0, 0],
      shanukama: [22, 7063650.0, 2, 17, 4, 0],
      rameshl: [26, 9078533.0, 0, 21, 5, 0],
    },
    above2: {
      rameshl: [4],
      madurangab: [7],
      shanukama: [5],
      darshikasa: [1],
      mihirangah: [0],
      kavishkat: [7],
      madusankal: [53],
      shadeeshan: [31],
    },
    fullPaid: {
      kavishkat: [95, 68],
      shanukama: [139, 105],
      madurangab: [206, 155],
      darshikasa: [114, 82],
      rameshl: [121, 92],
      madusankal: [354, 228],
      shadeeshan: [376, 275],
    },
  },
  {
    monthKey: '2026-08',
    label: 'Aug 2026',
    ratio90: {
      madusankal: [313, 313, undefined, 'Sheet raw 31300% formula artifact normalized to 100.0%'],
      kavishkat: [104, 104, undefined, 'Sheet raw 10400% formula artifact normalized to 100.0%'],
      shadeeshan: [342, 342, undefined, 'Sheet raw 34200% formula artifact normalized to 100.0%'],
      madurangab: [234, 234, undefined, 'Sheet raw 23400% formula artifact normalized to 100.0%'],
      shanukama: [160, 160, undefined, 'Sheet raw 16000% formula artifact normalized to 100.0%'],
      darshikasa: [131, 131, undefined, 'Sheet raw 13100% formula artifact normalized to 100.0%'],
      rameshl: [139, 139, undefined, 'Sheet raw 13900% formula artifact normalized to 100.0%'],
    },
    debtor: {
      sandaruhi: [4348763.82, 4843096.72, 6],
      madurangab: [1461291.75, 1917297.45, 3],
      shadeeshan: [4447283.74, 4809241.76, 5],
      kavishkat: [984039.59, 1253261.18, 4],
      rameshl: [806368.69, 1067620.79, 2],
      shanukama: [867869.61, 1038610.49, 2],
      darshikasa: [507154.75, 663916.04, 2],
      shashinidi: [444000.63, 576295.99, 3],
      madusankal: [6874297.26, 6692746.49, 8],
    },
    npl: {
      madurangab: [970056.64, 2514420.03, 4],
      shanukama: [0, 748740.15, 2],
      rameshl: [987243.84, 1390919.72, 3],
      shashinidi: [570516.64, 894133.17, 5],
      kavishkat: [954542.54, 1254542.54, 4],
      darshikasa: [0, 291768.14, 1],
      shadeeshan: [6144486.85, 6415838.98, 7],
      madusankal: [11030005.51, 11057830.24, 13],
      sandaruhi: [7559897.45, 6781523.79, 9],
    },
    below3: {
      shadeeshan: [6283507.0, 5637191.06],
      madurangab: [4383926.0, 3790767.13],
      rameshl: [3128876.0, 2629223.02],
      darshikasa: [2311417.0, 1897383.2],
      shanukama: [2916167.0, 2597519.09],
      kavishkat: [2025803.0, 1747192.43],
      madusankal: [5749390.0, 5733276.37],
    },
    disbursement: {
      madurangab: [37, 15143940.0, 8, 17, 11, 1],
      darshikasa: [15, 4508810.0, 1, 13, 1, 0],
      kavishkat: [13, 3734700.0, 0, 12, 1, 0],
      shanukama: [16, 3918565.0, 2, 11, 3, 0],
      rameshl: [23, 8614998.0, 0, 18, 4, 1],
    },
    above2: {
      rameshl: [4, 3],
      madurangab: [16, 4],
      shanukama: [7, 4],
      darshikasa: [3, 1],
      mihirangah: [0, 0],
      kavishkat: [10, 5],
      madusankal: [42, 35],
      shadeeshan: [33, 17],
    },
    fullPaid: {
      kavishkat: [104, 104, 'Sheet raw 10400% normalized'],
      shanukama: [162, 162, 'Sheet raw 16200% normalized'],
      madurangab: [236, 236, 'Sheet raw 23600% normalized'],
      darshikasa: [131, 131, 'Sheet raw 13100% normalized'],
      rameshl: [143, 143, 'Sheet raw 14300% normalized'],
      madusankal: [329, 329, 'Sheet raw 32900% normalized'],
      shadeeshan: [350, 350, 'Sheet raw 35000% normalized'],
    },
  },
  {
    monthKey: '2026-09',
    label: 'Sep 2026',
    ratio90: {
      madusankal: [315, 221],
      kavishkat: [118, 88],
      shadeeshan: [344, 275],
      madurangab: [271, 235],
      shanukama: [176, 154],
      darshikasa: [146, 134],
      rameshl: [162, 152],
    },
    debtor: {
      sandaruhi: [4843096.72, 4314745.13, 7],
      madurangab: [1917297.45, 2772486.75, 2],
      shadeeshan: [4809241.76, 4705240.77, 5],
      kavishkat: [1253261.18, 1721855.36, undefined],
      rameshl: [1079148.24, 1396875.15, 2],
      shanukama: [1038610.49, 1585452.51, undefined],
      darshikasa: [663916.04, 867720.39, undefined],
      shashinidi: [576295.99, 795891.97, 3],
      madusankal: [16180867.87, 18160268.03, undefined],
    },
    npl: {
      madurangab: [2514420.03, 3757263.73],
      shanukama: [748740.15, 1341755.4],
      rameshl: [1390919.72, 1365406.89],
      shashinidi: [894133.17, 1173285.19],
      kavishkat: [1254542.54, 2369918.62],
      darshikasa: [291768.14, 714421.36],
      shadeeshan: [6415838.98, 7000683.85],
      madusankal: [11057830.24, 11108856.68],
      sandaruhi: [6781523.79, 7101601.36],
    },
    below3: {
      shadeeshan: [6115467.27, 5830358.31],
      madurangab: [4716576.0, 3749214.54],
      rameshl: [3034878.0, 2709494.81],
      darshikasa: [2227381.0, 1994167.42],
      shanukama: [2923249.0, 2313763.23],
      kavishkat: [2008787.0, 1567875.81],
      madusankal: [5278137.58, 3878749.28],
    },
    disbursement: {
      madurangab: [35, 11939560.0, 4, 25, 5, 1],
      darshikasa: [12, 3098550.0, 0, 11, 1, 0],
      kavishkat: [10, 3054330.0, 0, 7, 3, 0],
      shanukama: [16, 4100295.0, 3, 12, 1, 0],
      rameshl: [14, 4518125.0, 0, 12, 1, 1],
    },
    above2: {
      rameshl: [6],
      madurangab: [18],
      shanukama: [8],
      darshikasa: [5],
      mihirangah: [0],
      kavishkat: [11],
      madusankal: [101],
      ravishanw: [6],
      shadeeshan: [29],
    },
    fullPaid: {
      kavishkat: [118, 68],
      shanukama: [176, 116],
      madurangab: [271, 177],
      darshikasa: [146, 104],
      rameshl: [162, 112],
      madusankal: [315, 184],
      shadeeshan: [344, 251],
    },
  },
  {
    monthKey: '2026-10',
    label: 'Oct 2026',
    ratio90: {
      madusankal: [369, 223],
      kavishkat: [126, 100],
      shadeeshan: [552, 451],
      madurangab: [302, 270],
      shanukama: [193, 167],
      ravishanw: [66, 55],
      darshikasa: [153, 136],
      rameshl: [176, 159],
    },
    debtor: {
      // sandaruhi & shashinidi resigned / handed over prior to Oct closing
      madurangab: [2746427.17, 3137134.24],
      shadeeshan: [5926542.0, 6241180.98],
      kavishkat: [1681120.11, 1626956.86],
      rameshl: [1357136.87, 1613056.49],
      shanukama: [1585452.51, 1388981.2],
      ravishanw: [795891.97, 714496.85],
      darshikasa: [806515.29, 936016.81],
      madusankal: [11112920.84, 11615273.9],
    },
    npl: {
      madurangab: [4198501.88, 3693227.06],
      shanukama: [1341755.4, 2520854.8],
      rameshl: [1365406.89, 1356881.19],
      kavishkat: [2369918.62, 2620591.0],
      darshikasa: [714421.36, 1508381.18],
      shadeeshan: [7827474.87, 8784589.4],
      madusankal: [18364232.9, 20256819.9],
    },
    below3: {
      shadeeshan: [9055911.39, 9935161.71],
      madurangab: [4665659.15, 5144160.0],
      rameshl: [3068000.91, 3331399.0],
      darshikasa: [2170649.11, 2349442.0],
      shanukama: [1183721.59, 1073675.0],
      kavishkat: [3131330.59, 3230668.0],
      madusankal: [2069855.17, 2175604.0], // wait: verify p.22 Row 8 & Row 9!
    },
    disbursement: {
      madurangab: [44, 12496460.0, 13, 26, 6, 0],
      darshikasa: [20, 5738000.0, 0, 17, 3, 0],
      kavishkat: [15, 4150230.0, 0, 12, 3, 0],
      shanukama: [16, 5345917.0, 2, 12, 2, 0],
      rameshl: [30, 11206465.0, 2, 18, 11, 0],
      ravishanw: [3, 575000.0, 0, 3, 0, 0],
      mihirangah: [16, 5925000.0, 0, 13, 3, 0],
    },
    fullPaid: {
      kavishkat: [126, 88],
      shanukama: [193, 142],
      madurangab: [302, 218],
      darshikasa: [153, 110],
      ravishanw: [66, 49],
      rameshl: [176, 132],
      madusankal: [369, 233],
      shadeeshan: [552, 395],
    },
  },
];

// Double check Oct Below 3 rows (p.22–23):
// Row 1: shadeeshan 9,055,911.39 / 9,935,161.71
// Row 2: madurangab 4,665,659.15 / 5,144,160.00
// Row 3: rameshl 3,068,000.91 / 3,331,399.00
// Row 4: darshikasa 2,170,649.11 / 2,349,442.00
// Row 5: ravishanw 1,183,721.59 / 1,073,675.00
// Row 6: mihirangah 0 / 0
// Row 7: shanukama 3,131,330.59 / 3,230,668.00
// Row 8: kavishkat 2,069,855.17 / 2,175,604.00
// Row 9: madusankal 5,675,147.18 / 6,066,446.90
// Let's fix that right inside the seed below!
APRIL_TO_OCTOBER_SEEDS[6].below3 = {
  shadeeshan: [9055911.39, 9935161.71],
  madurangab: [4665659.15, 5144160.0],
  rameshl: [3068000.91, 3331399.0],
  darshikasa: [2170649.11, 2349442.0],
  ravishanw: [1183721.59, 1073675.0],
  shanukama: [3131330.59, 3230668.0],
  kavishkat: [2069855.17, 2175604.0],
  madusankal: [5675147.18, 6066446.9],
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildMonthFromSeed(seed: RawMonthSeed): HistoricalMonthDataset {
  const officerSet = new Set<string>();
  const addKeys = (rec?: Record<string, unknown>) => {
    if (!rec) return;
    Object.keys(rec).forEach((k) => officerSet.add(k.toLowerCase()));
  };
  addKeys(seed.ratio90);
  addKeys(seed.debtor);
  addKeys(seed.npl);
  addKeys(seed.below3);
  addKeys(seed.disbursement);
  addKeys(seed.above2);
  addKeys(seed.fullPaid);
  addKeys(seed.notPaid);

  const officers: HistoricalOfficerMonthMetrics[] = [];
  for (const offKey of officerSet) {
    const profile = getOfficerProfile(offKey);
    const r90 = seed.ratio90?.[offKey];
    const deb = seed.debtor?.[offKey];
    const npl = seed.npl?.[offKey];
    const b3 = seed.below3?.[offKey];
    const disb = seed.disbursement?.[offKey];
    const ab2 = seed.above2?.[offKey];
    const fp = seed.fullPaid?.[offKey];
    const np = seed.notPaid?.[offKey];

    const hasRealActivity = Boolean(
      r90 ||
        deb ||
        npl ||
        b3 ||
        (disb && (disb[0] > 0 || disb[1] > 0)) ||
        (ab2 && ab2[0] > 0) ||
        fp ||
        (np && (np[1] > 0 || np[2] > 0)),
    );

    const activeInMonth =
      isOfficerActiveInMonth(profile, seed.monthKey) && hasRealActivity;

    const totalContracts = r90 ? r90[0] : undefined;
    const belowOneCount = r90 ? r90[1] : undefined;
    const ratio90Pct =
      totalContracts && totalContracts > 0 && belowOneCount !== undefined
        ? round1((belowOneCount / totalContracts) * 100)
        : undefined;

    const openingDebtor = deb ? deb[0] : undefined;
    const closingDebtor = deb ? deb[1] : undefined;
    const debtorVariance =
      openingDebtor !== undefined && closingDebtor !== undefined
        ? round2(openingDebtor - closingDebtor)
        : undefined;

    const openingNpl = npl ? npl[0] : undefined;
    const closingNpl = npl ? npl[1] : undefined;
    const nplVariance =
      openingNpl !== undefined && closingNpl !== undefined
        ? round2(openingNpl - closingNpl)
        : undefined;

    const below3DueBudget = b3 ? b3[0] : undefined;
    const below3Collection = b3 ? b3[1] : undefined;
    const below3RatioPct =
      below3DueBudget && below3DueBudget > 0 && below3Collection !== undefined
        ? round1((below3Collection / below3DueBudget) * 100)
        : undefined;
    const below3Variance =
      below3Collection !== undefined && below3DueBudget !== undefined
        ? round2(below3Collection - below3DueBudget)
        : undefined;

    const fullPaidTotalContracts = fp ? fp[0] : undefined;
    const fullPaidCount = fp ? fp[1] : undefined;
    const fullPaidRatioPct =
      fullPaidTotalContracts &&
      fullPaidTotalContracts > 0 &&
      fullPaidCount !== undefined
        ? round1((fullPaidCount / fullPaidTotalContracts) * 100)
        : undefined;

    officers.push({
      officer: profile.officer,
      department: profile.department as OfficerDepartment,
      role: profile.defaultRole,
      employmentStatus: profile.employmentStatus,
      activeInMonth,
      ...(totalContracts !== undefined ? { totalContracts } : {}),
      ...(belowOneCount !== undefined ? { belowOneCount } : {}),
      ...(ratio90Pct !== undefined ? { ratio90Pct } : {}),
      ...(r90?.[3] ? { rawRatioAnomalyNote: r90[3] } : {}),
      ...(openingDebtor !== undefined ? { openingDebtor } : {}),
      ...(closingDebtor !== undefined ? { closingDebtor } : {}),
      ...(deb?.[2] !== undefined ? { debtorRatioPct: deb[2] } : {}),
      ...(debtorVariance !== undefined ? { debtorVariance } : {}),
      ...(openingNpl !== undefined ? { openingNpl } : {}),
      ...(closingNpl !== undefined ? { closingNpl } : {}),
      ...(npl?.[2] !== undefined ? { nplRatioPct: npl[2] } : {}),
      ...(nplVariance !== undefined ? { nplVariance } : {}),
      ...(below3DueBudget !== undefined ? { below3DueBudget } : {}),
      ...(below3Collection !== undefined ? { below3Collection } : {}),
      ...(below3RatioPct !== undefined ? { below3RatioPct } : {}),
      ...(below3Variance !== undefined ? { below3Variance } : {}),
      ...(disb
        ? {
            disbursementCases: disb[0],
            disbursementFinanceAmount: disb[1],
            disbursementMb: disb[2],
            disbursementFb: disb[3],
            disbursementTw: disb[4],
            disbursementOther: disb[5],
          }
        : {}),
      ...(ab2 ? { above2Count: ab2[0], ...(ab2[1] !== undefined ? { above2Target: ab2[1] } : {}) } : {}),
      ...(fullPaidTotalContracts !== undefined ? { fullPaidTotalContracts } : {}),
      ...(fullPaidCount !== undefined ? { fullPaidCount } : {}),
      ...(fullPaidRatioPct !== undefined ? { fullPaidRatioPct } : {}),
      ...(fp?.[2] && !r90?.[3] ? { rawRatioAnomalyNote: fp[2] } : {}),
      ...(np
        ? {
            notPaidThisMonth: np[0],
            notPaidTotal: np[1],
            notPaidCollectedCount: np[2],
          }
        : {}),
    });
  }

  officers.sort((a, b) => a.officer.localeCompare(b.officer));

  return {
    monthKey: seed.monthKey,
    label: seed.label,
    source: 'pdf_baseline',
    officers,
  };
}

export const HISTORICAL_BASELINE_MONTHS: HistoricalMonthDataset[] =
  APRIL_TO_OCTOBER_SEEDS.map(buildMonthFromSeed);
