// The types of the ministry, by the level that a reader looks for. Runs both at build time and in the browser.
export const LEVELS = {
  paud: [
    'TK',
    'KB',
    'RA',
    'SPS',
    'TPA',
    'PAUDQ',
    'SPK TK',
    'SPK KB',
    'Taman Seminari',
    'Pratama Widyalaya',
    'Nava Dhammasekha',
  ],
  sd: ['SD', 'MI', 'SPK SD', 'SDTK', 'Adi Widyalaya', 'Mula Dhammasekha', 'PDF Ula', 'SPM Ula'],
  smp: ['SMP', 'MTs', 'SPK SMP', 'SMPTK', 'Madyama Widyalaya', 'PDF Wustha', 'SPM Wustha'],
  sma: [
    'SMA',
    'MA',
    'SMK',
    'MAK',
    'SPK SMA',
    'SMTK',
    'SMAK',
    'SMAg.K',
    'Utama Widyalaya',
    'Utama Widyalaya Kejuruan',
    'Uttama Dhammasekha',
    'PDF Ulya',
    'SPM Ulya',
  ],
  slb: ['SLB'],
  // Sekolah Rakyat and Sekolah Nasional Terintegrasi can have more than one level.
  other: ['PKBM', 'SKB', 'Kursus', 'Pondok Pesantren', 'Sekolah Rakyat', 'Sekolah Nasional Terintegrasi'],
};

const levels = new Map(Object.entries(LEVELS).flatMap(([level, types]) => types.map((type) => [type, level])));

export const levelOf = (type) => levels.get(type);

// The types with numbers of students that can be compared.
export const COMPARED = ['SD', 'SMP', 'SMA', 'SMK'];
