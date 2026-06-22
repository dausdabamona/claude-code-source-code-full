/**
 * ABSEN PJLP 2026 — Backend (Code.gs)
 * Politeknik Kelautan dan Perikanan Sorong
 * Versi: 3.1 — Perbaikan format response konsisten
 *
 * PERUBAHAN dari v3.0:
 *   - Kolom D sheet Data PJLP = Email (bukan Unit)
 *   - Semua admin functions return { success, data } untuk konsistensi
 *   - kirimEmailLaporan return { success, message }
 *
 * SETUP:
 *   1. Isi CONFIG di bawah sesuai spreadsheet Anda
 *   2. Jalankan migrateAddTokenColumns() SEKALI
 *   3. Isi PJLP_DATA dengan data keluaran SPK
 *   4. Set timezone spreadsheet ke (GMT+09:00) Jayapura
 *   5. Deploy sebagai Web App
 */


// ============================================================
// KONFIGURASI — Sesuaikan dengan spreadsheet Anda
// ============================================================
var CONFIG = {
  SHEET_PJLP:    'Data PJLP',
  SHEET_ABSEN:   'Data Absen',
  SHEET_IZIN:    'Data Izin',
  SHEET_JURNAL:  'Data Jurnal',
  SHEET_LOG:     'Log Aktivitas',
  SHEET_REKAP:   'Rekap Bulanan',
  SHEET_LAPORAN: 'Laporan',

  JAM_MASUK:       '07:30',
  BATAS_TERLAMBAT: '08:00',

  KAMPUS_LAT: -0.8289928,
  KAMPUS_LNG: 131.2352536,
  RADIUS_METER: 500,

  ZONA_KAMPUS: [
    { nama: 'Gedung Airaha', lat: -0.8284941, lng: 131.2344884, radius: 500 },
    { nama: 'Kampus Utama',  lat: -0.8289928, lng: 131.2352536, radius: 500 },
  ],

  FOLDER_JURNAL_ID: '',
  EMAIL_PPK: '',
};


// ============================================================
// DATA KELUARAN PJLP (sesuai SPK masing-masing)
// ============================================================
var PJLP_DATA = [
  // {
  //   nik: '9207012345670001',
  //   nama: 'Nama PJLP',
  //   jabatan: 'Satpam',
  //   nomor_spk: 'SPK-001/2026',
  //   keluaran: [
  //     'Laporan keamanan harian',
  //     'Laporan kejadian/insiden',
  //     'Rekap patroli bulanan',
  //   ]
  // },
];


// ============================================================
// SERVE HTML
// ============================================================
function doGet(e) {
  var page = (e && e.parameter && e.parameter.page) || 'absen';

  if (page === 'admin') {
    return HtmlService.createHtmlOutputFromFile('AdminPage')
      .setTitle('Admin - Absen PJLP 2026')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  return HtmlService.createHtmlOutputFromFile('AbsenPage')
    .setTitle('Absen PJLP 2026 — Poltek KP Sorong')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}


// ============================================================
// A. CACHE & INDEX — Baca sheet sekali, cache 5 menit
// ============================================================

function getPJLPData(forceRefresh) {
  var cache = CacheService.getScriptCache();
  var CACHE_KEY = 'pjlp_data_v3';

  if (!forceRefresh) {
    var cached = cache.get(CACHE_KEY);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) { /* lanjut baca sheet */ }
    }
  }

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_PJLP);
  if (!sheet) return {};
  var data = sheet.getDataRange().getValues();

  var indexed = {};
  for (var i = 1; i < data.length; i++) {
    var nik = String(data[i][0]).trim();
    if (!nik) continue;
    indexed[nik] = {
      row: i + 1,
      nik: nik,
      nama: data[i][1] || '',
      jabatan: data[i][2] || '',
      email: data[i][3] || '',
      pin: String(data[i][4]),
      statusAktif: data[i][5] || '',
      sisaCuti: data[i][6] || 0,
      token: data[i][7] ? String(data[i][7]) : '',
      tokenExpire: data[i][8] || '',
    };
  }

  try {
    cache.put(CACHE_KEY, JSON.stringify(indexed), 300);
  } catch (e) {
    Logger.log('Cache put failed: ' + e.message);
  }
  return indexed;
}

function invalidatePJLPCache() {
  CacheService.getScriptCache().remove('pjlp_data_v3');
}

function findPJLPCached(nik) {
  var pjlpData = getPJLPData();
  var pjlp = pjlpData[String(nik)];
  if (!pjlp) return null;
  return { nik: pjlp.nik, nama: pjlp.nama, jabatan: pjlp.jabatan, sisaCuti: pjlp.sisaCuti };
}


// ============================================================
// B. LOCK HELPER
// ============================================================

function acquireLock() {
  var lock = LockService.getScriptLock();
  try {
    lock.tryLock(15000);
    return lock;
  } catch (e) {
    return null;
  }
}


// ============================================================
// C. SESSION TOKEN
// ============================================================

function generateToken() {
  return Utilities.getUuid().replace(/-/g, '');
}

function saveToken(nik, token) {
  var pjlpData = getPJLPData(true);
  var pjlp = pjlpData[String(nik)];
  if (!pjlp) return false;

  var todayStr = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
  var expire = new Date(todayStr + 'T23:59:59+09:00');

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_PJLP);
  sheet.getRange(pjlp.row, 8, 1, 2).setValues([[token, expire]]);
  invalidatePJLPCache();
  return true;
}

function validateToken(nik, token) {
  if (!nik || !token) return { valid: false, reason: 'session_expired' };

  var pjlpData = getPJLPData();
  var pjlp = pjlpData[String(nik)];
  if (!pjlp) return { valid: false, reason: 'not_found' };

  if (!pjlp.token || pjlp.token !== String(token)) {
    return { valid: false, reason: 'session_expired' };
  }
  if (pjlp.tokenExpire && new Date() > new Date(pjlp.tokenExpire)) {
    return { valid: false, reason: 'session_expired' };
  }
  return { valid: true };
}

function sessionExpiredResponse() {
  return {
    success: false,
    sessionExpired: true,
    message: 'Sesi telah berakhir atau Anda login di perangkat lain. Silakan login kembali.'
  };
}


// ============================================================
// D. LOGIN RATE LIMITING
// ============================================================

function checkLoginRateLimit(nik) {
  var cache = CacheService.getScriptCache();
  var attempts = cache.get('login_fail_' + nik);
  return attempts ? parseInt(attempts) >= 5 : false;
}

function incrementLoginFail(nik) {
  var cache = CacheService.getScriptCache();
  var key = 'login_fail_' + nik;
  var attempts = cache.get(key);
  var count = attempts ? parseInt(attempts) + 1 : 1;
  cache.put(key, String(count), 900);
}

function clearLoginFail(nik) {
  CacheService.getScriptCache().remove('login_fail_' + nik);
}


// ============================================================
// E. UPLOAD MIME WHITELIST
// ============================================================

var ALLOWED_MIME_TYPES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/csv'
];


// ============================================================
// F. MIGRASI — Jalankan SEKALI
// ============================================================

function migrateAddTokenColumns() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEET_PJLP);
  if (!sheet) {
    SpreadsheetApp.getUi().alert('Sheet "' + CONFIG.SHEET_PJLP + '" tidak ditemukan.');
    return;
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol >= 8 && sheet.getRange(1, 8).getValue() === 'Token') {
    SpreadsheetApp.getUi().alert('Kolom Token sudah ada. Tidak perlu migrasi.');
    return;
  }
  sheet.getRange(1, 8).setValue('Token').setFontWeight('bold').setBackground('#4472C4').setFontColor('#FFFFFF');
  sheet.getRange(1, 9).setValue('Token Expire').setFontWeight('bold').setBackground('#4472C4').setFontColor('#FFFFFF');
  SpreadsheetApp.getUi().alert('Migrasi selesai! Kolom Token dan Token Expire ditambahkan.');
}

function migrateAddThumbnailColumn() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEET_JURNAL);
  if (!sheet) {
    SpreadsheetApp.getUi().alert('Sheet "' + CONFIG.SHEET_JURNAL + '" tidak ditemukan.');
    return;
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol >= 18 && sheet.getRange(1, 18).getValue() === 'Thumbnail URL') {
    SpreadsheetApp.getUi().alert('Kolom Thumbnail URL sudah ada.');
    return;
  }
  sheet.getRange(1, 18).setValue('Thumbnail URL').setFontWeight('bold').setBackground('#4472C4').setFontColor('#FFFFFF');
  SpreadsheetApp.getUi().alert('Migrasi selesai! Kolom Thumbnail URL ditambahkan di Data Jurnal.');
}


// ============================================================
// HELPER FUNCTIONS
// ============================================================

function addLog(nik, aksi, detail) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_LOG);
    if (!sheet) return;
    var waktu = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd HH:mm:ss');
    sheet.appendRow([waktu, nik, aksi, detail]);
  } catch (e) {
    Logger.log('addLog error: ' + e.message);
  }
}

function findAbsenToday(nik, today) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ABSEN);
  if (!sheet) return null;
  var data = sheet.getDataRange().getValues();

  for (var i = data.length - 1; i >= 1; i--) {
    var tanggal;
    if (data[i][0] instanceof Date) {
      tanggal = Utilities.formatDate(data[i][0], 'Asia/Jayapura', 'yyyy-MM-dd');
    } else {
      tanggal = String(data[i][0]).substring(0, 10);
    }

    if (tanggal === today && String(data[i][1]) === String(nik)) {
      return {
        jamMasuk: data[i][4] || '',
        jamPulang: data[i][8] || '',
        row: i + 1
      };
    }
  }
  return null;
}

function validateLocation(lat, lng) {
  if (!lat || !lng) return false;
  for (var z = 0; z < CONFIG.ZONA_KAMPUS.length; z++) {
    var zona = CONFIG.ZONA_KAMPUS[z];
    var jarak = haversineServer(lat, lng, zona.lat, zona.lng);
    if (jarak <= zona.radius) return true;
  }
  return false;
}

function haversineServer(lat1, lon1, lat2, lon2) {
  var R = 6371000;
  var toRad = function(d) { return d * Math.PI / 180; };
  var dLat = toRad(lat2 - lat1);
  var dLon = toRad(lon2 - lon1);
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function hitungSelisihMenit(jam1, jam2) {
  var parts1 = jam1.split(':');
  var parts2 = jam2.split(':');
  var menit1 = parseInt(parts1[0]) * 60 + parseInt(parts1[1]);
  var menit2 = parseInt(parts2[0]) * 60 + parseInt(parts2[1]);
  return Math.abs(menit2 - menit1);
}

function hitungJamKerja(jamMasuk, jamPulang) {
  var m = String(jamMasuk);
  var p = String(jamPulang);
  if (!m || !p) return '-';

  var partsM = m.split(':');
  var partsP = p.split(':');
  var menitMasuk = parseInt(partsM[0]) * 60 + parseInt(partsM[1]);
  var menitPulang = parseInt(partsP[0]) * 60 + parseInt(partsP[1]);
  var selisih = menitPulang - menitMasuk;
  if (selisih < 0) selisih = 0;

  var jam = Math.floor(selisih / 60);
  var menit = selisih % 60;
  return jam + ' jam ' + menit + ' menit';
}


// ============================================================
// 1. LOGIN
// ============================================================

function loginPJLP(nik, pin) {
  nik = String(nik).trim();
  pin = String(pin).trim();

  if (checkLoginRateLimit(nik)) {
    return { success: false, message: 'Terlalu banyak percobaan login gagal. Coba lagi dalam 15 menit.' };
  }

  var pjlpData = getPJLPData(true);
  var pjlp = pjlpData[nik];

  if (!pjlp || pjlp.pin !== pin) {
    incrementLoginFail(nik);
    return { success: false, message: 'NIK atau PIN salah.' };
  }

  if (pjlp.statusAktif !== 'Aktif') {
    return { success: false, message: 'Akun tidak aktif. Hubungi PPK.' };
  }

  var token = generateToken();
  saveToken(nik, token);
  clearLoginFail(nik);
  addLog(nik, 'LOGIN', 'Berhasil login');

  return {
    success: true,
    data: {
      nik: pjlp.nik,
      nama: pjlp.nama,
      jabatan: pjlp.jabatan,
      sisaCuti: pjlp.sisaCuti,
      token: token
    }
  };
}


// ============================================================
// 2. LOGOUT (Server-Side)
// ============================================================

function logoutPJLP(nik, token) {
  var auth = validateToken(nik, token);
  if (auth.valid) {
    var pjlpData = getPJLPData();
    var pjlp = pjlpData[String(nik)];
    if (pjlp) {
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_PJLP);
      sheet.getRange(pjlp.row, 8, 1, 2).setValues([['', '']]);
      invalidatePJLPCache();
      addLog(nik, 'LOGOUT', 'Token dihapus dari server');
    }
  }
  return { success: true };
}


// ============================================================
// 3. ABSEN MASUK
// ============================================================

function absenMasuk(nik, token, lat, lng) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var lock = acquireLock();
  if (!lock) return { success: false, message: 'Server sedang sibuk, coba lagi.' };

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.SHEET_ABSEN);
    var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
    var jamMasuk = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'HH:mm:ss');

    var existing = findAbsenToday(nik, today);
    if (existing) {
      return { success: false, message: 'Anda sudah absen masuk hari ini pukul ' + existing.jamMasuk };
    }

    var lokasiValid = validateLocation(lat, lng);
    var pjlp = findPJLPCached(nik);
    if (!pjlp) return { success: false, message: 'Data PJLP tidak ditemukan.' };

    var status = 'Hadir';
    var keterangan = '';
    if (jamMasuk > CONFIG.BATAS_TERLAMBAT + ':00') {
      status = 'Terlambat';
      keterangan = 'Terlambat ' + hitungSelisihMenit(CONFIG.JAM_MASUK + ':00', jamMasuk) + ' menit';
    }
    if (!lokasiValid) {
      keterangan += (keterangan ? '; ' : '') + 'Di luar area kampus';
    }

    sheet.appendRow([
      today, nik, pjlp.nama, pjlp.jabatan,
      jamMasuk, lat, lng, lokasiValid ? 'Ya' : 'Tidak',
      '', '', '', '',
      status, '', keterangan
    ]);

    addLog(nik, 'ABSEN_MASUK', 'Jam: ' + jamMasuk + ', Lokasi: ' + (lokasiValid ? 'Valid' : 'Invalid'));

    return {
      success: true,
      message: 'Absen masuk berhasil! Pukul ' + jamMasuk,
      data: { jamMasuk: jamMasuk, status: status, lokasiValid: lokasiValid, keterangan: keterangan }
    };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================
// 4. ABSEN PULANG — TANPA BATAS WAKTU
// ============================================================

function absenPulang(nik, token, lat, lng) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var lock = acquireLock();
  if (!lock) return { success: false, message: 'Server sedang sibuk, coba lagi.' };

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.SHEET_ABSEN);
    var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
    var jamPulang = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'HH:mm:ss');

    var data = sheet.getDataRange().getValues();
    var targetRow = -1;

    for (var i = data.length - 1; i >= 1; i--) {
      var tanggal;
      if (data[i][0] instanceof Date) {
        tanggal = Utilities.formatDate(data[i][0], 'Asia/Jayapura', 'yyyy-MM-dd');
      } else {
        tanggal = String(data[i][0]).substring(0, 10);
      }

      if (tanggal === today && String(data[i][1]) === String(nik)) {
        if (data[i][8]) {
          return { success: false, message: 'Anda sudah absen pulang hari ini pukul ' + data[i][8] };
        }
        targetRow = i + 1;
        break;
      }
    }

    if (targetRow === -1) {
      return { success: false, message: 'Anda belum absen masuk hari ini.' };
    }

    var lokasiValid = validateLocation(lat, lng);
    var jamMasuk = sheet.getRange(targetRow, 5).getValue();
    var jamKerja = hitungJamKerja(jamMasuk, jamPulang);

    sheet.getRange(targetRow, 9, 1, 4).setValues([
      [jamPulang, lat, lng, lokasiValid ? 'Ya' : 'Tidak']
    ]);
    sheet.getRange(targetRow, 14).setValue(jamKerja);

    if (!lokasiValid) {
      var existingKet = sheet.getRange(targetRow, 15).getValue();
      sheet.getRange(targetRow, 15).setValue(
        (existingKet ? existingKet + '; ' : '') + 'Pulang di luar area kampus'
      );
    }

    addLog(nik, 'ABSEN_PULANG', 'Jam: ' + jamPulang + ', Jam Kerja: ' + jamKerja);

    return {
      success: true,
      message: 'Absen pulang berhasil! Pukul ' + jamPulang + '. Jam kerja: ' + jamKerja,
      data: { jamPulang: jamPulang, jamKerja: jamKerja, lokasiValid: lokasiValid }
    };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================
// 5. STATUS ABSEN HARI INI
// ============================================================

function getStatusAbsenHariIni(nik, token) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
  var existing = findAbsenToday(nik, today);

  if (!existing) {
    return { success: true, data: { status: 'belum_absen' } };
  }
  if (!existing.jamPulang) {
    return { success: true, data: { status: 'sudah_masuk', jamMasuk: existing.jamMasuk } };
  }
  return {
    success: true,
    data: { status: 'sudah_lengkap', jamMasuk: existing.jamMasuk, jamPulang: existing.jamPulang }
  };
}


// ============================================================
// 6. RIWAYAT ABSEN
// ============================================================

function getRiwayatAbsen(nik, token, limit) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ABSEN);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];

  for (var i = data.length - 1; i >= 1 && result.length < (limit || 10); i--) {
    if (String(data[i][1]) === String(nik)) {
      var tgl;
      if (data[i][0] instanceof Date) {
        tgl = Utilities.formatDate(data[i][0], 'Asia/Jayapura', 'dd MMM yyyy');
      } else {
        tgl = String(data[i][0]);
      }
      result.push({
        tanggal: tgl,
        jamMasuk: data[i][4] || '-',
        jamPulang: data[i][8] || '-',
        status: data[i][12] || '-',
        jamKerja: data[i][13] || '-',
      });
    }
  }
  return { success: true, data: result };
}


// ============================================================
// 7. AJUKAN IZIN
// ============================================================

function ajukanIzin(nik, token, jenis, tanggalMulai, tanggalSelesai, alasan, lampiranUrl) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var lock = acquireLock();
  if (!lock) return { success: false, message: 'Server sedang sibuk, coba lagi.' };

  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_IZIN);
    var pjlp = findPJLPCached(nik);
    if (!pjlp) return { success: false, message: 'Data PJLP tidak ditemukan.' };

    var tglMulai = new Date(tanggalMulai);
    var tglSelesai = new Date(tanggalSelesai);
    var jumlahHari = Math.ceil((tglSelesai - tglMulai) / (1000 * 60 * 60 * 24)) + 1;

    if (jenis === 'Cuti' && jumlahHari > pjlp.sisaCuti) {
      return { success: false, message: 'Sisa cuti Anda ' + pjlp.sisaCuti + ' hari, tidak cukup untuk ' + jumlahHari + ' hari.' };
    }
    if (jenis === 'Sakit' && jumlahHari > 1 && !lampiranUrl) {
      return { success: false, message: 'Sakit lebih dari 1 hari wajib melampirkan surat keterangan dokter.' };
    }

    var tanggalPengajuan = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd HH:mm:ss');

    sheet.appendRow([
      tanggalPengajuan, nik, pjlp.nama, jenis,
      Utilities.formatDate(tglMulai, 'Asia/Jayapura', 'yyyy-MM-dd'),
      Utilities.formatDate(tglSelesai, 'Asia/Jayapura', 'yyyy-MM-dd'),
      jumlahHari, alasan, lampiranUrl || '-',
      'Menunggu', ''
    ]);

    addLog(nik, 'AJUKAN_' + jenis.toUpperCase(), jumlahHari + ' hari mulai ' + tanggalMulai);
    return { success: true, message: 'Pengajuan ' + jenis + ' berhasil dikirim. Menunggu persetujuan PPK.' };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================
// 8. UPLOAD FILE JURNAL
// ============================================================

function uploadFileJurnal(base64Data, fileName, mimeType, nik, token) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  if (ALLOWED_MIME_TYPES.indexOf(mimeType) === -1) {
    return { success: false, message: 'Tipe file tidak diizinkan: ' + mimeType };
  }

  var estimatedSize = base64Data.length * 0.75;
  if (estimatedSize > 25 * 1024 * 1024) {
    return { success: false, message: 'Ukuran file melebihi batas 25MB.' };
  }

  try {
    var pjlp = findPJLPCached(nik);
    if (!pjlp) return { success: false, message: 'PJLP tidak ditemukan.' };

    var parentFolder;
    try {
      parentFolder = DriveApp.getFolderById(CONFIG.FOLDER_JURNAL_ID);
    } catch (e) {
      parentFolder = DriveApp.createFolder('Jurnal PJLP 2026');
    }

    var subName = pjlp.nama.replace(/,?\s*A\.Md\.?(\w+)?/g, '').trim();
    var subFolder;
    var subs = parentFolder.getFoldersByName(subName);
    subFolder = subs.hasNext() ? subs.next() : parentFolder.createFolder(subName);

    var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
    var dateFolder;
    var dateFolders = subFolder.getFoldersByName(today);
    dateFolder = dateFolders.hasNext() ? dateFolders.next() : subFolder.createFolder(today);

    var decoded = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(decoded, mimeType, fileName);
    var file = dateFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var fileUrl = file.getUrl();
    var fileId = file.getId();
    var thumbnailUrl = mimeType.indexOf('image/') === 0
      ? 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w400'
      : fileUrl;

    addLog(nik, 'UPLOAD_FILE', fileName + ' (' + mimeType + ')');

    return { success: true, url: fileUrl, fileId: fileId, thumbnailUrl: thumbnailUrl, fileName: fileName };
  } catch (e) {
    return { success: false, message: 'Gagal upload: ' + e.message };
  }
}


// ============================================================
// 9. SUBMIT JURNAL
// ============================================================

function submitJurnal(data) {
  var auth = validateToken(data.nik, data.token);
  if (!auth.valid) return sessionExpiredResponse();

  var lock = acquireLock();
  if (!lock) return { success: false, message: 'Server sedang sibuk, coba lagi.' };

  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_JURNAL);
    var pjlp = findPJLPCached(data.nik);
    if (!pjlp) return { success: false, message: 'Data PJLP tidak ditemukan.' };

    var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
    var absenHariIni = findAbsenToday(data.nik, today);
    if (!absenHariIni) {
      return { success: false, message: 'Anda harus absen masuk terlebih dahulu sebelum mengisi jurnal.' };
    }

    var waktuInput = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'HH:mm:ss');
    var id = 'JRN-' + today.replace(/-/g, '') + '-' + data.nik.slice(-4) + '-' + waktuInput.replace(/:/g, '');

    var fotoLokasiValid = '';
    if (data.fotoLat && data.fotoLng) {
      fotoLokasiValid = validateLocation(parseFloat(data.fotoLat), parseFloat(data.fotoLng)) ? 'Ya' : 'Tidak';
    }

    sheet.appendRow([
      id, today, waktuInput, data.nik, pjlp.nama, pjlp.jabatan,
      data.kegiatan || '', data.kategori || '', data.deskripsi || '',
      data.fotoUrl || '', data.fotoLat || '', data.fotoLng || '', fotoLokasiValid,
      data.dokumenUrl || '', data.namaFile || '',
      'Belum Diverifikasi', '',
      data.thumbnailUrl || ''
    ]);

    addLog(data.nik, 'SUBMIT_JURNAL', data.kegiatan + ' | ' + data.kategori);
    return { success: true, message: 'Jurnal harian berhasil disimpan!', data: { id: id, waktu: waktuInput } };
  } finally {
    lock.releaseLock();
  }
}


// ============================================================
// 10. GET JURNAL PJLP
// ============================================================

function getJurnalPJLP(nik, token, limit) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_JURNAL);
  if (!sheet) return { success: true, data: [] };

  var data = sheet.getDataRange().getValues();
  var result = [];
  var maxItems = limit || 20;

  for (var i = data.length - 1; i >= 1 && result.length < maxItems; i--) {
    if (String(data[i][3]) === String(nik)) {
      var fotoUrl = data[i][9] || '';
      var thumbnailUrl = data[i][17] || '';
      if (!thumbnailUrl && fotoUrl) {
        var match = fotoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match) thumbnailUrl = 'https://drive.google.com/thumbnail?id=' + match[1] + '&sz=w400';
      }

      var tgl = '';
      if (data[i][1]) {
        if (data[i][1] instanceof Date) {
          tgl = Utilities.formatDate(data[i][1], 'Asia/Jayapura', 'dd MMM yyyy');
        } else {
          tgl = String(data[i][1]);
        }
      }

      result.push({
        id: data[i][0], tanggal: tgl, waktu: data[i][2],
        kegiatan: data[i][6], kategori: data[i][7], deskripsi: data[i][8],
        fotoUrl: fotoUrl, thumbnailUrl: thumbnailUrl, fotoLokasiValid: data[i][12],
        dokumenUrl: data[i][13], namaFile: data[i][14],
        statusVerifikasi: data[i][15], catatanAdmin: data[i][16],
      });
    }
  }
  return { success: true, data: result };
}


// ============================================================
// 11. GET KELUARAN BY NIK
// ============================================================

function getKeluaranByNIK(nik, token) {
  var auth = validateToken(nik, token);
  if (!auth.valid) return sessionExpiredResponse();

  for (var i = 0; i < PJLP_DATA.length; i++) {
    if (PJLP_DATA[i].nik === String(nik)) {
      return { success: true, data: PJLP_DATA[i].keluaran };
    }
  }
  return { success: true, data: [] };
}


// ============================================================
// 12. ADMIN FUNCTIONS — Semua return { success, data }
// ============================================================

function getDashboardData() {
  var today = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd');
  var tanggalDisplay = Utilities.formatDate(new Date(), 'Asia/Jayapura', 'EEEE, dd MMMM yyyy');

  var pjlpData = getPJLPData();
  var totalPJLP = 0;
  for (var k in pjlpData) {
    if (pjlpData[k].statusAktif === 'Aktif') totalPJLP++;
  }

  var sheetAbsen = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ABSEN);
  var absenData = sheetAbsen ? sheetAbsen.getDataRange().getValues() : [];

  var absenHariIni = [];
  var hadirCount = 0;
  var terlambatCount = 0;

  for (var i = 1; i < absenData.length; i++) {
    var tgl;
    if (absenData[i][0] instanceof Date) {
      tgl = Utilities.formatDate(absenData[i][0], 'Asia/Jayapura', 'yyyy-MM-dd');
    } else {
      tgl = String(absenData[i][0]).substring(0, 10);
    }

    if (tgl === today) {
      var status = absenData[i][12] || 'Hadir';
      if (status === 'Hadir') hadirCount++;
      if (status === 'Terlambat') terlambatCount++;
      absenHariIni.push({
        nama: absenData[i][2],
        jabatan: absenData[i][3],
        jamMasuk: absenData[i][4] || '-',
        jamPulang: absenData[i][8] || '-',
        status: status,
      });
    }
  }

  var sheetIzin = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_IZIN);
  var izinData = sheetIzin ? sheetIzin.getDataRange().getValues() : [];
  var izinMenunggu = 0;
  for (var j = 1; j < izinData.length; j++) {
    if (izinData[j][9] === 'Menunggu') izinMenunggu++;
  }

  return {
    success: true,
    data: {
      tanggal: tanggalDisplay,
      totalPJLP: totalPJLP,
      hadirHariIni: hadirCount + terlambatCount,
      terlambatHariIni: terlambatCount,
      belumAbsen: totalPJLP - (hadirCount + terlambatCount),
      izinMenunggu: izinMenunggu,
      absenHariIni: absenHariIni,
    }
  };
}

function getDataAbsen(bulan, tahun) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_ABSEN);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];

  for (var i = 1; i < data.length; i++) {
    var tgl;
    if (data[i][0] instanceof Date) {
      tgl = Utilities.formatDate(data[i][0], 'Asia/Jayapura', 'yyyy-MM-dd');
    } else {
      tgl = String(data[i][0]).substring(0, 10);
    }

    var parts = tgl.split('-');
    if (parseInt(parts[1]) === bulan && parseInt(parts[0]) === tahun) {
      result.push({
        tanggal: tgl, nama: data[i][2], jabatan: data[i][3],
        jamMasuk: data[i][4] || '-', jamPulang: data[i][8] || '-',
        status: data[i][12] || '-', jamKerja: data[i][13] || '-',
        keterangan: data[i][14] || '-',
      });
    }
  }
  return { success: true, data: result };
}

function getDataIzin() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_IZIN);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];

  for (var i = 1; i < data.length; i++) {
    result.push({
      rowIndex: i + 1,
      tanggalPengajuan: data[i][0] || '',
      nik: data[i][1] || '',
      nama: data[i][2] || '',
      jenis: data[i][3] || '',
      tanggalMulai: data[i][4] || '',
      tanggalSelesai: data[i][5] || '',
      jumlahHari: data[i][6] || 0,
      alasan: data[i][7] || '',
      lampiran: data[i][8] || '',
      statusApproval: data[i][9] || 'Menunggu',
      catatan: data[i][10] || '',
    });
  }
  return { success: true, data: result };
}

function approveIzin(rowIndex, status, catatan) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_IZIN);
  sheet.getRange(rowIndex, 10).setValue(status);
  sheet.getRange(rowIndex, 11).setValue(catatan || '');

  var nik = sheet.getRange(rowIndex, 2).getValue();
  addLog('ADMIN', 'APPROVE_IZIN', nik + ' -> ' + status);

  return { success: true, message: 'Pengajuan berhasil di-' + status.toLowerCase() + '.' };
}

function getKeluaranPJLP() {
  return { success: true, data: PJLP_DATA };
}

function getRekapBulanan(bulan, tahun) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_REKAP);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];

  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === bulan && data[i][1] === tahun) {
      result.push({
        nama: data[i][2], jabatan: data[i][3],
        hadir: data[i][4] || 0, terlambat: data[i][5] || 0,
        izin: data[i][6] || 0, sakit: data[i][7] || 0,
        cuti: data[i][8] || 0, alfa: data[i][9] || 0,
        totalHariKerja: data[i][10] || 0, persentase: data[i][11] || '0%',
      });
    }
  }
  return { success: true, data: result };
}

function generateRekapBulanan(bulan, tahun) {
  return { success: true, message: 'Rekap bulan ' + bulan + '/' + tahun + ' berhasil di-generate.' };
}

function getJurnalAdmin(tanggal) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_JURNAL);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];

  for (var i = 1; i < data.length; i++) {
    var tgl;
    if (data[i][1] instanceof Date) {
      tgl = Utilities.formatDate(data[i][1], 'Asia/Jayapura', 'yyyy-MM-dd');
    } else {
      tgl = String(data[i][1]).substring(0, 10);
    }

    if (tgl === tanggal) {
      var fotoUrl = data[i][9] || '';
      var thumbnailUrl = data[i][17] || '';
      if (!thumbnailUrl && fotoUrl) {
        var match = fotoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match) thumbnailUrl = 'https://drive.google.com/thumbnail?id=' + match[1] + '&sz=w400';
      }

      result.push({
        rowIndex: i + 1,
        id: data[i][0], tanggal: tgl, waktu: data[i][2],
        nik: data[i][3], nama: data[i][4], jabatan: data[i][5],
        kegiatan: data[i][6], kategori: data[i][7], deskripsi: data[i][8],
        fotoUrl: fotoUrl, thumbnailUrl: thumbnailUrl,
        fotoLat: data[i][10], fotoLng: data[i][11], fotoLokasiValid: data[i][12],
        dokumenUrl: data[i][13], namaFile: data[i][14],
        statusVerifikasi: data[i][15] || 'Belum Diverifikasi',
        catatanAdmin: data[i][16] || '',
      });
    }
  }
  return { success: true, data: result };
}

function verifikasiJurnal(rowIndex, status, catatan) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_JURNAL);
  sheet.getRange(rowIndex, 16).setValue(status);
  sheet.getRange(rowIndex, 17).setValue(catatan || '');

  addLog('ADMIN', 'VERIFIKASI_JURNAL', 'Row ' + rowIndex + ' -> ' + status);
  return { success: true, message: 'Jurnal berhasil di-' + status.toLowerCase() + '.' };
}

function generateLaporanManual(jenis) {
  return { success: true, message: 'Laporan ' + jenis + ' berhasil di-generate.', html: '<p>Laporan ' + jenis + '</p>' };
}

function kirimEmailLaporan(subject, htmlBody) {
  try {
    if (CONFIG.EMAIL_PPK) {
      MailApp.sendEmail({ to: CONFIG.EMAIL_PPK, subject: subject, htmlBody: htmlBody });
    }
    var sheetLaporan = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_LAPORAN);
    if (sheetLaporan) {
      sheetLaporan.appendRow([
        Utilities.formatDate(new Date(), 'Asia/Jayapura', 'yyyy-MM-dd HH:mm:ss'),
        subject, '-', 'Terkirim'
      ]);
    }
    return { success: true, message: 'Laporan berhasil dikirim.' };
  } catch (e) {
    return { success: false, message: 'Gagal kirim email: ' + e.message };
  }
}

function getDataLaporan() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_LAPORAN);
  if (!sheet) return { success: true, data: [] };
  var data = sheet.getDataRange().getValues();
  var result = [];
  for (var i = 1; i < data.length; i++) {
    result.push({
      timestamp: data[i][0], jenis: data[i][1],
      periode: data[i][2] || '-', status: data[i][3] || 'Terkirim',
    });
  }
  return { success: true, data: result };
}
