/**
 * ============================================================================
 * BACKEND SERVERLESS PORTAL KEANGGOTAAN ALUMNI TMUA UII
 * Google Apps Script (Web App) + Google Sheets + Google Drive
 * ============================================================================
 * Akun Pemilik & Super Admin Utama: alumniulilalbabuii@gmail.com
 * Frontend Publik: https://alumniulilalbabuii.github.io
 *
 * CARA PASANG SINGKAT:
 * 1. Login ke https://script.google.com memakai akun alumniulilalbabuii@gmail.com
 * 2. Buat Project Baru -> tempel seluruh isi file ini ke Code.gs
 * 3. Isi GOOGLE_CLIENT_ID di bawah dengan Client ID dari Google Cloud Console
 * 4. Pilih fungsi `setupDatabase` lalu klik tombol Run (Izinkan akses Sheets & Drive)
 * 5. Klik Deploy -> New deployment -> Web app:
 *      - Execute as: Me (alumniulilalbabuii@gmail.com)
 *      - Who has access: Anyone
 * 6. Salin URL Web App yang muncul ke file assets/config.js di repo github.io
 */

const SUPER_ADMIN_EMAIL = 'alumniulilalbabuii@gmail.com';

// Google OAuth 2.0 Web Client ID Portal Alumni TMUA UII:
const GOOGLE_CLIENT_ID = '725991513583-9oc3am51l86o4e97mi1q9ic6t0vge2pt.apps.googleusercontent.com';

const MEMBER_COLUMNS = [
  'id', 'full_name', 'email', 'phone', 'tmua_generation', 'uii_generation',
  'domicile_country_type', 'domicile_country', 'province', 'city',
  'domicile_district', 'domicile_village', 'domicile_address', 'domicile_postal_code',
  'ktp_country_type', 'ktp_country', 'ktp_province', 'ktp_city',
  'ktp_district', 'ktp_village', 'ktp_address', 'postal_code',
  'consent', 'status', 'roles', 'member_number',
  'gender', 'birth_date', 'blood_type', 'is_blood_donor', 'marital_status',
  'spouse_name', 'children_count', 'study_program', 'latest_education',
  'job', 'main_institution', 'expertise', 'side_job', 'monthly_income_range',
  'infak_commitment', 'infak_payment_method', 'website', 'photo_url', 'ktp_url',
  'rejected_reason', 'created_at', 'admin_verified_at', 'card_doc_url'
];

// ==================== 1. INISIALISASI DATABASE & FOLDER DRIVE ====================
function setupDatabase() {
  const props = PropertiesService.getScriptProperties();

  // Buat atau ambil Spreadsheet DB_Alumni_TMUA_UII
  let ssId = props.getProperty('SPREADSHEET_ID');
  let ss;
  if (ssId) {
    ss = SpreadsheetApp.openById(ssId);
  } else {
    ss = SpreadsheetApp.create('DB_Alumni_TMUA_UII');
    ssId = ss.getId();
    props.setProperty('SPREADSHEET_ID', ssId);
  }

  // Sheet 1: members
  let memberSheet = ss.getSheetByName('members');
  if (!memberSheet) {
    memberSheet = ss.getSheets()[0];
    memberSheet.setName('members');
    memberSheet.appendRow(MEMBER_COLUMNS);
    memberSheet.getRange(1, 1, 1, MEMBER_COLUMNS.length).setFontWeight('bold').setBackground('#0f5132').setFontColor('#ffffff');
    memberSheet.setFrozenRows(1);
  }

  // Sheet 2: audit_logs
  let auditSheet = ss.getSheetByName('audit_logs');
  if (!auditSheet) {
    auditSheet = ss.insertSheet('audit_logs');
    auditSheet.appendRow(['time', 'action', 'actor', 'detail']);
    auditSheet.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#0f5132').setFontColor('#ffffff');
    auditSheet.setFrozenRows(1);
  }

  // Buat Folder Google Drive: TMUA_Membership / Pas_Foto & KTP
  let rootFolderId = props.getProperty('ROOT_FOLDER_ID');
  let rootFolder;
  if (rootFolderId) {
    rootFolder = DriveApp.getFolderById(rootFolderId);
  } else {
    rootFolder = DriveApp.createFolder('TMUA_Membership');
    props.setProperty('ROOT_FOLDER_ID', rootFolder.getId());
    // Pindahkan file Spreadsheet ke dalam folder TMUA_Membership agar rapi
    DriveApp.getFileById(ssId).moveTo(rootFolder);
  }

  let photoFolderId = props.getProperty('PHOTO_FOLDER_ID');
  if (!photoFolderId) {
    const f = rootFolder.createFolder('Pas_Foto');
    props.setProperty('PHOTO_FOLDER_ID', f.getId());
  }

  let ktpFolderId = props.getProperty('KTP_FOLDER_ID');
  if (!ktpFolderId) {
    const f = rootFolder.createFolder('KTP_Privat');
    props.setProperty('KTP_FOLDER_ID', f.getId());
  }

  // Pastikan akun Super Admin utama tercatat di sheet members
  const existing = readAllMembers_(memberSheet);
  const hasSuper = existing.some(m => String(m.email).toLowerCase() === SUPER_ADMIN_EMAIL);
  if (!hasSuper) {
    const now = nowIso_();
    const rowObj = {
      id: 1,
      full_name: 'Pengurus Pusat Alumni TMUA UII',
      email: SUPER_ADMIN_EMAIL,
      phone: '081200000001',
      tmua_generation: '2000',
      uii_generation: '1998',
      city: 'Sleman',
      province: 'DI Yogyakarta',
      consent: true,
      status: 'admin_verified',
      roles: ['super_admin', 'admin', 'anggota'],
      member_number: 'TMUA-2000-00001',
      created_at: now,
      admin_verified_at: now
    };
    memberSheet.appendRow(objectToRow_(rowObj));
    appendAudit_(auditSheet, 'inisialisasi_database', SUPER_ADMIN_EMAIL, 'Database DB_Alumni_TMUA_UII dan Super Admin utama dibuat.');
  }

  Logger.log('SETUP BERHASIL!');
  Logger.log('URL Google Sheets: ' + ss.getUrl());
  Logger.log('URL Folder Google Drive: ' + rootFolder.getUrl());
}

// ==================== 2. HTTP ENDPOINT (WEB APP) ====================
function doGet() {
  return jsonOut_({
    ok: true,
    data: {
      service: 'Portal Keanggotaan Alumni TMUA UII (Google Apps Script)',
      status: 'aktif'
    }
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = String(body.action || '').trim();
    const idToken = String(body.id_token || '').trim();
    const payload = body.payload || {};

    if (!action) throw new Error('Parameter action tidak ditemukan.');

    // Endpoint publik (tanpa login)
    if (action === 'public_summary') {
      const { memberSheet } = getSheets_();
      const members = readAllMembers_(memberSheet);
      return jsonOut_({
        ok: true,
        data: {
          stats: computeStats_(members),
          region_top: groupVerified_(members, 'province').slice(0, 6),
          generations: groupVerified_(members, 'tmua_generation').slice(0, 6)
        }
      });
    }

    // Semua endpoint lain WAJIB verifikasi Google ID Token
    const googleUser = verifyGoogleIdToken_(idToken);
    const actorEmail = googleUser.email.toLowerCase();

    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const result = handleAuthenticatedAction_(action, payload, googleUser, actorEmail);
      return jsonOut_({ ok: true, data: result });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function handleAuthenticatedAction_(action, payload, googleUser, actorEmail) {
  const writeActions = { register_self: 1, update_my_profile: 1, admin_create_member: 1, admin_update_member: 1 };
  if (writeActions[action] && payload && typeof payload === 'object') normalizeMemberTextFields_(payload);
  const { memberSheet, auditSheet } = getSheets_();
  const members = readAllMembers_(memberSheet);
  const actorMember = members.find(m => m.email.toLowerCase() === actorEmail) || null;
  const actorRoles = actorEmail === SUPER_ADMIN_EMAIL
    ? (actorMember ? ['super_admin', 'admin', 'anggota'] : ['super_admin', 'admin'])
    : (actorMember ? normalizeRoles_(actorMember) : ['anggota']);
  const isAdmin = actorRoles.includes('admin') || actorRoles.includes('super_admin');
  const isSuper = actorRoles.includes('super_admin');

  switch (action) {
    case 'auth_google': {
      if (actorMember) {
        return {
          registered: true,
          user: {
            email: actorMember.email,
            name: actorMember.full_name || googleUser.name,
            picture: actorMember.photo_url || googleUser.picture || '',
            roles: normalizeRoles_(actorMember),
            member_id: actorMember.id,
            status: actorMember.status
          }
        };
      }
      return {
        registered: actorEmail === SUPER_ADMIN_EMAIL,
        user: {
          email: actorEmail,
          name: googleUser.name || actorEmail.split('@')[0],
          picture: googleUser.picture || '',
          roles: actorRoles,
          member_id: null,
          status: 'unregistered'
        }
      };
    }

    case 'register_self': {
      if (actorMember) throw new Error('Email Anda sudah terdaftar dalam basis data alumni.');
      if (!payload.consent) throw new Error('Persetujuan pemrosesan data wajib disetujui.');
      const nextId = getNextId_(members);
      const isSup = actorEmail === SUPER_ADMIN_EMAIL;
      const now = nowIso_();
      const newMember = {
        ...payload,
        id: nextId,
        full_name: String(payload.full_name || googleUser.name || '').trim(),
        email: actorEmail,
        consent: true,
        status: isSup ? 'admin_verified' : 'email_verified',
        roles: isSup ? ['super_admin', 'admin', 'anggota'] : ['anggota'],
        member_number: isSup ? makeMemberNumber_(payload.tmua_generation, nextId) : '',
        photo_url: googleUser.picture || '',
        ktp_url: '',
        rejected_reason: '',
        created_at: now,
        admin_verified_at: isSup ? now : ''
      };
      memberSheet.appendRow(objectToRow_(newMember));
      appendAudit_(auditSheet, 'pendaftaran_mandiri', actorEmail, `Anggota baru #${nextId}: ${newMember.full_name}`);
      return newMember;
    }

    case 'get_my_profile': {
      return actorMember ? { ...actorMember, roles: normalizeRoles_(actorMember) } : null;
    }

    case 'update_my_profile': {
      if (!actorMember) throw new Error('Data anggota tidak ditemukan.');
      const allowed = [
        'full_name', 'phone', 'tmua_generation', 'uii_generation',
        'domicile_country_type', 'domicile_country', 'province', 'city',
        'domicile_district', 'domicile_village', 'domicile_address', 'domicile_postal_code',
        'ktp_country_type', 'ktp_country', 'ktp_province', 'ktp_city',
        'ktp_district', 'ktp_village', 'ktp_address', 'postal_code',
        'gender', 'birth_date', 'blood_type', 'is_blood_donor', 'marital_status',
        'spouse_name', 'children_count', 'study_program', 'latest_education',
        'job', 'main_institution', 'expertise', 'side_job', 'monthly_income_range',
        'infak_commitment', 'infak_payment_method', 'website'
      ];
      allowed.forEach(k => { if (payload[k] !== undefined) actorMember[k] = payload[k]; });
      // Jika sudah punya nomor anggota dan Angkatan TMUA diubah, otomatis sesuaikan tahun pada nomor anggota
      if (actorMember.status === 'admin_verified' && actorMember.member_number) {
        actorMember.member_number = syncMemberNumberGeneration_(actorMember.member_number, actorMember.tmua_generation, actorMember.id);
      }
      writeMemberRow_(memberSheet, actorMember);
      appendAudit_(auditSheet, 'pembaruan_profil_mandiri', actorEmail, `Profil diperbarui oleh anggota #${actorMember.id}`);
      return actorMember;
    }

    case 'upload_my_file': {
      if (!actorMember) throw new Error('Data anggota tidak ditemukan.');
      const kind = payload.kind === 'photo' ? 'photo' : 'ktp';
      const url = saveBase64ToDrive_(actorMember.id, kind, payload.filename || 'berkas.jpg', payload.data_url);
      if (kind === 'photo') actorMember.photo_url = url;
      else actorMember.ktp_url = url;
      writeMemberRow_(memberSheet, actorMember);
      appendAudit_(auditSheet, 'unggah_berkas', actorEmail, `Unggah ${kind === 'photo' ? 'Pas Foto' : 'KTP'} ke Google Drive`);
      return actorMember;
    }

    case 'admin_list_members': {
      if (!isAdmin) throw new Error('Akses ditolak. Khusus Admin atau Super Admin.');
      let list = members.map(m => ({ ...m, roles: normalizeRoles_(m) }));
      const q = String(payload.q || '').trim().toLowerCase();
      if (q) {
        list = list.filter(m =>
          [m.full_name, m.email, m.phone, m.city, m.province, m.member_number, m.job, m.tmua_generation]
            .some(v => String(v || '').toLowerCase().includes(q))
        );
      }
      if (payload.status && payload.status !== 'ALL') list = list.filter(m => m.status === payload.status);
      if (payload.generation && payload.generation !== 'ALL') list = list.filter(m => String(m.tmua_generation) === String(payload.generation));
      if (payload.province && payload.province !== 'ALL') list = list.filter(m => m.province === payload.province);
      list.sort((a, b) => Number(b.id) - Number(a.id));

      return {
        members: list,
        stats: computeStats_(members),
        generations: [...new Set(members.map(m => String(m.tmua_generation || '')).filter(Boolean))].sort(),
        provinces: [...new Set(members.map(m => String(m.province || '')).filter(Boolean))].sort()
      };
    }

    case 'admin_get_member': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      return { ...found, roles: normalizeRoles_(found) };
    }

    case 'admin_create_member': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const email = String(payload.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) throw new Error('Format email tidak valid.');
      if (members.some(m => m.email.toLowerCase() === email)) throw new Error('Email sudah terdaftar.');
      const nextId = getNextId_(members);
      const st = payload.status || 'admin_verified';
      const now = nowIso_();
      const nextSeq = st === 'admin_verified' ? getNextVerifiedSequence_(members) : 0;
      const created = {
        ...payload,
        id: nextId,
        email,
        consent: true,
        status: st,
        roles: email === SUPER_ADMIN_EMAIL ? ['super_admin', 'admin', 'anggota'] : ['anggota'],
        member_number: st === 'admin_verified' ? makeMemberNumber_(payload.tmua_generation, nextSeq) : '',
        photo_url: '',
        ktp_url: '',
        rejected_reason: '',
        created_at: now,
        admin_verified_at: st === 'admin_verified' ? now : ''
      };
      memberSheet.appendRow(objectToRow_(created));
      appendAudit_(auditSheet, 'admin_tambah_anggota', actorEmail, `Menambah #${nextId}: ${created.full_name}`);
      return created;
    }

    case 'admin_update_member': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      if (payload.email) {
        const newEm = String(payload.email).trim().toLowerCase();
        if (members.some(m => m.email.toLowerCase() === newEm && Number(m.id) !== Number(found.id))) {
          throw new Error('Email sudah digunakan anggota lain.');
        }
        found.email = newEm;
      }
      const prevMemberNum = String(found.member_number || '').trim();
      const explicitMemberNum = (typeof payload.member_number === 'string') ? payload.member_number.trim() : null;
      Object.keys(payload).forEach(k => {
        if (k === 'id' || k === 'email' || k === 'roles' || k === '_row' || k === 'member_number') return;
        if (payload[k] !== undefined) found[k] = payload[k];
      });
      if (found.status === 'admin_verified') {
        if (explicitMemberNum && explicitMemberNum !== prevMemberNum) {
          // Admin mengubah nomor anggota secara manual — pastikan tidak bentrok dengan anggota lain
          const dupNum = members.some(m => Number(m.id) !== Number(found.id) && String(m.member_number || '').trim().toUpperCase() === explicitMemberNum.toUpperCase());
          if (dupNum) throw new Error('Nomor anggota ' + explicitMemberNum + ' sudah digunakan anggota lain.');
          found.member_number = explicitMemberNum.toUpperCase();
        } else if (prevMemberNum) {
          // Pertahankan nomor urut belakang, tetapi otomatis perbarui bagian Angkatan TMUA
          found.member_number = syncMemberNumberGeneration_(prevMemberNum, found.tmua_generation, found.id);
        } else {
          // Baru pertama kali diverifikasi -> pakai urutan terverifikasi berikutnya (bukan row ID!)
          found.member_number = makeMemberNumber_(found.tmua_generation, getNextVerifiedSequence_(members));
        }
        if (!found.admin_verified_at) found.admin_verified_at = nowIso_();
        found.rejected_reason = '';
      }
      writeMemberRow_(memberSheet, found);
      appendAudit_(auditSheet, 'admin_ubah_anggota', actorEmail, `Memperbarui #${found.id}: ${found.full_name} (${found.member_number || '-'})`);
      return found;
    }

    case 'admin_verify_member': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      found.status = 'admin_verified';
      found.rejected_reason = '';
      found.admin_verified_at = nowIso_();
      if (!found.member_number) {
        found.member_number = makeMemberNumber_(found.tmua_generation, getNextVerifiedSequence_(members));
      } else {
        found.member_number = syncMemberNumberGeneration_(found.member_number, found.tmua_generation, found.id);
      }
      writeMemberRow_(memberSheet, found);
      appendAudit_(auditSheet, 'verifikasi_admin', actorEmail, `Menyetujui #${found.id} -> ${found.member_number}`);
      return found;
    }

    case 'admin_reject_member': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      if (found.email.toLowerCase() === SUPER_ADMIN_EMAIL) throw new Error('Super Admin utama tidak dapat ditolak.');
      found.status = 'rejected';
      found.rejected_reason = String(payload.reason || '').trim();
      writeMemberRow_(memberSheet, found);
      appendAudit_(auditSheet, 'tolak_pendaftaran', actorEmail, `Menolak #${found.id}: ${found.rejected_reason}`);
      return found;
    }

    case 'admin_delete_member': {
      if (!isSuper) throw new Error('Penghapusan permanen khusus Super Admin.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      if (found.email.toLowerCase() === SUPER_ADMIN_EMAIL) throw new Error('Super Admin utama tidak dapat dihapus.');
      memberSheet.deleteRow(found._row);
      appendAudit_(auditSheet, 'hapus_anggota', actorEmail, `Menghapus #${found.id}: ${found.full_name}`);
      return { deleted: true, id: found.id };
    }

    case 'superadmin_toggle_admin': {
      if (!isSuper) throw new Error('Hanya Super Admin yang dapat mengatur peran Admin.');
      const found = members.find(m => Number(m.id) === Number(payload.id));
      if (!found) throw new Error('Data anggota tidak ditemukan.');
      if (found.email.toLowerCase() === SUPER_ADMIN_EMAIL) throw new Error('Hak akses Super Admin utama permanen.');
      const roles = new Set(normalizeRoles_(found));
      if (payload.grant) roles.add('admin');
      else roles.delete('admin');
      found.roles = [...roles];
      writeMemberRow_(memberSheet, found);
      appendAudit_(auditSheet, payload.grant ? 'tunjuk_admin' : 'cabut_admin', actorEmail, `${payload.grant ? 'Menunjuk' : 'Mencabut'} Admin: ${found.full_name}`);
      return found;
    }

    case 'admin_reports': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      return {
        stats: computeStats_(members),
        province: groupVerified_(members, 'province'),
        city: groupVerified_(members, 'city'),
        job: groupVerified_(members, 'job'),
        generation: groupVerified_(members, 'tmua_generation'),
        education: groupVerified_(members, 'latest_education')
      };
    }

    case 'admin_audit_logs': {
      if (!isAdmin) throw new Error('Akses ditolak.');
      const lastRow = auditSheet.getLastRow();
      if (lastRow <= 1) return [];
      const rows = auditSheet.getRange(2, 1, lastRow - 1, 4).getValues();
      return rows
        .map(r => ({ time: String(r[0]), action: String(r[1]), actor: String(r[2]), detail: String(r[3]) }))
        .reverse()
        .slice(0, 100);
    }

    default:
      throw new Error('Aksi tidak dikenali: ' + action);
  }
}

// ==================== 3. HELPER VERIFIKASI GOOGLE & DRIVE ====================
function verifyGoogleIdToken_(idToken) {
  if (!idToken) throw new Error('Token autentikasi Google tidak ditemukan. Silakan masuk ulang.');
  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Sesi Google tidak valid atau telah kedaluwarsa. Silakan masuk kembali.');
  }
  const info = JSON.parse(resp.getContentText());
  if (GOOGLE_CLIENT_ID && !GOOGLE_CLIENT_ID.startsWith('ISI_') && info.aud !== GOOGLE_CLIENT_ID) {
    throw new Error('Client ID token Google tidak sesuai dengan konfigurasi portal.');
  }
  if (info.email_verified !== 'true' && info.email_verified !== true) {
    throw new Error('Email akun Google belum terverifikasi.');
  }
  return {
    email: String(info.email || '').toLowerCase(),
    name: String(info.name || ''),
    picture: String(info.picture || '')
  };
}

function saveBase64ToDrive_(memberId, kind, filename, dataUrl) {
  const props = PropertiesService.getScriptProperties();
  const folderId = kind === 'photo' ? props.getProperty('PHOTO_FOLDER_ID') : props.getProperty('KTP_FOLDER_ID');
  if (!folderId) throw new Error('Folder Drive belum diinisialisasi. Jalankan fungsi setupDatabase() terlebih dahulu.');

  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('Format berkas tidak valid.');
  const mimeType = match[1];
  const bytes = Utilities.base64Decode(match[2]);
  const ext = (filename.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const safeName = `member_${memberId}_${kind}_${Date.now()}.${ext}`;
  const blob = Utilities.newBlob(bytes, mimeType, safeName);

  const folder = DriveApp.getFolderById(folderId);
  const file = folder.createFile(blob);

  if (kind === 'photo') {
    // Pas foto dapat dilihat di Kartu Anggota Digital melalui link thumbnail Drive
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return `https://lh3.googleusercontent.com/d/${file.getId()}=w400`;
  }
  // Berkas KTP dijaga PRIVAT hanya untuk akun pemilik Drive (alumniulilalbabuii@gmail.com)
  return file.getUrl();
}

// ==================== 4. HELPER SPREADSHEET ====================
function getSheets_() {
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!ssId) throw new Error('Database belum dibuat. Jalankan fungsi setupDatabase() di Apps Script terlebih dahulu.');
  const ss = SpreadsheetApp.openById(ssId);
  return {
    memberSheet: ss.getSheetByName('members'),
    auditSheet: ss.getSheetByName('audit_logs')
  };
}

function readAllMembers_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, MEMBER_COLUMNS.length).getValues();
  return values.map((row, idx) => {
    const obj = { _row: idx + 2 };
    MEMBER_COLUMNS.forEach((col, cIdx) => {
      let val = row[cIdx];
      if (col === 'id') val = Number(val);
      else if (col === 'consent' || col === 'is_blood_donor') val = (val === true || val === 'TRUE' || val === 'true');
      else if (col === 'children_count') val = (val === '' || val === null) ? null : Number(val);
      else if (col === 'roles') val = String(val || 'anggota').split(',').map(s => s.trim()).filter(Boolean);
      else val = val === null || val === undefined ? '' : String(val);
      obj[col] = val;
    });
    return obj;
  });
}

function objectToRow_(obj) {
  return MEMBER_COLUMNS.map(col => {
    const val = obj[col];
    if (col === 'roles') return Array.isArray(val) ? val.join(',') : String(val || 'anggota');
    if (val === null || val === undefined) return '';
    return val;
  });
}

function writeMemberRow_(sheet, obj) {
  if (!obj._row) throw new Error('Baris anggota tidak ditemukan.');
  sheet.getRange(obj._row, 1, 1, MEMBER_COLUMNS.length).setValues([objectToRow_(obj)]);
}

function appendAudit_(auditSheet, action, actor, detail) {
  auditSheet.appendRow([nowIso_(), action, actor, detail]);
}

function normalizeRoles_(member) {
  const em = String(member.email || '').toLowerCase();
  const set = new Set(Array.isArray(member.roles) ? member.roles : ['anggota']);
  set.add('anggota');
  if (em === SUPER_ADMIN_EMAIL) {
    set.add('super_admin');
    set.add('admin');
  }
  const ordered = [];
  if (set.has('super_admin')) ordered.push('super_admin');
  if (set.has('admin')) ordered.push('admin');
  if (set.has('anggota')) ordered.push('anggota');
  return ordered;
}

function getNextId_(members) {
  return members.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0) + 1;
}

function extractSequence_(memberNumber) {
  const s = String(memberNumber || '').trim();
  const m = s.match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

/**
 * Mengambil nomor urut berikutnya KHUSUS berdasarkan anggota yang sudah memiliki nomor (terverifikasi).
 * Pendaftar yang belum diverifikasi tidak akan pernah memakan nomor urut!
 * Juga mengisi celah kosong jika nomor urut sebelumnya belum terpakai.
 */
function getNextVerifiedSequence_(members) {
  const used = new Set();
  members.forEach(m => {
    if (m.status === 'admin_verified' && m.member_number) {
      const seq = extractSequence_(m.member_number);
      if (seq > 0) used.add(seq);
    }
  });
  let seq = 1;
  while (used.has(seq)) seq++;
  return seq;
}

function makeMemberNumber_(gen, seq) {
  const cleanGen = String(gen || 'NA').replace(/\s+/g, '');
  return `TMUA-${cleanGen}-${String(seq).padStart(4, '0')}`;
}

function syncMemberNumberGeneration_(existingNumber, gen, fallbackSeq) {
  const seq = extractSequence_(existingNumber) || Number(fallbackSeq) || 1;
  return makeMemberNumber_(gen, seq);
}

/**
 * Utilitas sekali klik di Apps Script (pilih `rapikanNomorAnggota` -> klik Run):
 * 1. Menyesuaikan tahun Angkatan TMUA pada seluruh nomor anggota (mis. Nugroho 2008 -> 2004).
 * 2. Merapikan celah nomor urut anggota baru yang loncat (mis. 00058 -> 0057 bila 0057 kosong).
 */
function rapikanNomorAnggota() {
  const { memberSheet, auditSheet } = getSheets_();
  const members = readAllMembers_(memberSheet);
  const used = new Set();
  let updatedCount = 0;

  // Langkah 1: Sinkronkan angkatan & format 4 digit untuk semua anggota terverifikasi
  const verified = members
    .filter(m => m.status === 'admin_verified' && m.member_number)
    .sort((a, b) => extractSequence_(a.member_number) - extractSequence_(b.member_number));

  verified.forEach(m => {
    let seq = extractSequence_(m.member_number);
    // Jika ada celah kosong pada nomor urut baru (misal 57 kosong tapi 58 ada), isi celah terkecil
    let targetSeq = seq;
    let firstGap = 1;
    while (used.has(firstGap)) firstGap++;
    if (seq > 56 && firstGap < seq) {
      targetSeq = firstGap;
    }
    used.add(targetSeq);
    const ideal = makeMemberNumber_(m.tmua_generation, targetSeq);
    if (m.member_number !== ideal) {
      Logger.log(`Update ${m.full_name}: ${m.member_number} -> ${ideal}`);
      m.member_number = ideal;
      writeMemberRow_(memberSheet, m);
      updatedCount++;
    }
  });

  if (updatedCount > 0) {
    appendAudit_(auditSheet, 'rapikan_nomor_anggota', SUPER_ADMIN_EMAIL, `Merapikan ${updatedCount} nomor anggota secara otomatis.`);
  }
  Logger.log(`Selesai! Total nomor anggota diperbarui: ${updatedCount}`);
}

function computeStats_(members) {
  const counts = { total: members.length, email_pending: 0, email_verified: 0, admin_verified: 0, rejected: 0 };
  const gens = new Set();
  const provs = new Set();
  members.forEach(m => {
    if (counts[m.status] !== undefined) counts[m.status]++;
    if (m.tmua_generation) gens.add(String(m.tmua_generation));
    if (m.province) provs.add(String(m.province));
  });
  return { ...counts, generations_count: gens.size, provinces_count: provs.size };
}

function groupVerified_(members, key) {
  const map = {};
  members.filter(m => m.status === 'admin_verified').forEach(m => {
    const lbl = (m[key] && String(m[key]).trim()) ? String(m[key]).trim() : 'Belum diisi';
    map[lbl] = (map[lbl] || 0) + 1;
  });
  return Object.entries(map)
    .map(([label, total]) => ({ label, total }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

function formatTitleCase_(raw) {
  let s = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  const up = s.toUpperCase();
  if (up === 'DI YOGYAKARTA' || up === 'DAERAH ISTIMEWA YOGYAKARTA') return 'DI Yogyakarta';
  if (up === 'DKI JAKARTA') return 'DKI Jakarta';
  if (up === 'NANGGROE ACEH DARUSSALAM') return 'Aceh';
  const keepUpper = {
    DKI:1, DI:1, DIY:1, RT:1, RW:1, KM:1, PT:1, CV:1, RS:1, RSUD:1, UII:1, UNS:1, UGM:1, ITB:1,
    BUMN:1, PNS:1, ASN:1, TNI:1, POLRI:1, BSI:1, BRI:1, BNI:1, BCA:1, QRIS:1, IT:1, TMUA:1, ATMU:1,
    D3:1, D4:1, S1:1, S2:1, S3:1, I:1, II:1, III:1, IV:1, V:1, VI:1, VII:1, VIII:1, IX:1, X:1, KH:1
  };
  const exact = {
    'dr.': 'Dr.', 'prof.': 'Prof.', 'ir.': 'Ir.', 'drs.': 'Drs.', 'dra.': 'Dra.', 'h.': 'H.', 'hj.': 'Hj.',
    's.t.': 'S.T.', 's.kom.': 'S.Kom.', 's.e.': 'S.E.', 's.h.': 'S.H.', 's.si.': 'S.Si.', 's.psi.': 'S.Psi.',
    's.pd.': 'S.Pd.', 'm.eng.': 'M.Eng.', 'm.kom.': 'M.Kom.', 'm.sc.': 'M.Sc.', 'm.si.': 'M.Si.',
    'm.t.': 'M.T.', 'm.m.': 'M.M.', 'm.h.': 'M.H.', 'ph.d.': 'Ph.D.', 'apt.': 'Apt.',
    'jl.': 'Jl.', 'no.': 'No.', 'gg.': 'Gg.', 'kab.': 'Kab.', 'kec.': 'Kec.', 'kel.': 'Kel.'
  };
  const lowerMid = { bin:1, binti:1, di:1, ke:1, dari:1, dan:1, yang:1, of:1 };
  s = s.replace(/\s*\/\s*/g, ' / ');
  return s.split(' ').map((w, idx) => {
    const low = w.toLowerCase();
    if (exact[low]) return exact[low];
    const cleanUp = w.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (keepUpper[cleanUp] && w.replace(/[.,]/g, '').toUpperCase() === cleanUp) return w.toUpperCase();
    if (idx > 0 && lowerMid[low]) return low;
    return w.replace(/[A-Za-zÀ-ÿ]+/g, part => part[0].toUpperCase() + part.slice(1).toLowerCase());
  }).join(' ').replace(/\bDi Yogyakarta\b/g, 'DI Yogyakarta').replace(/\bDki Jakarta\b/g, 'DKI Jakarta');
}

function normalizeMemberTextFields_(obj) {
  const fields = [
    'full_name', 'spouse_name', 'domicile_country', 'province', 'city',
    'domicile_district', 'domicile_village', 'domicile_address',
    'ktp_country', 'ktp_province', 'ktp_city', 'ktp_district', 'ktp_village', 'ktp_address',
    'study_program', 'job', 'main_institution', 'expertise', 'side_job', 'marital_status'
  ];
  fields.forEach(k => {
    if (typeof obj[k] === 'string' && obj[k].trim()) obj[k] = formatTitleCase_(obj[k]);
  });
  return obj;
}

function nowIso_() {
  return new Date().toISOString().slice(0, 19) + 'Z';
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
