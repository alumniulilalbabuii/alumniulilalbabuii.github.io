(() => {
  'use strict';

  const STORAGE_KEY = 'tmua_portal_data_v3';
  const SESSION_KEY = 'tmua_portal_session_v2';

  const normMember = (obj) => (window.TMUA_REGIONS?.normalizeMemberFields ? window.TMUA_REGIONS.normalizeMemberFields(obj) : obj);

  const cfg = () => window.TMUA_CONFIG || {};
  const isLive = () => Boolean((cfg().APPS_SCRIPT_URL || '').trim());
  const superEmail = () => String(cfg().SUPER_ADMIN_EMAIL || 'alumniulilalbabuii@gmail.com').trim().toLowerCase();

  function nowIso() {
    return new Date().toISOString().slice(0, 19) + 'Z';
  }

  function extractSequence(memberNumber) {
    const m = String(memberNumber || '').trim().match(/(\d+)$/);
    return m ? Number(m[1]) : 0;
  }

  function getNextVerifiedSequence(members) {
    const used = new Set();
    members.forEach(m => {
      if (m.status === 'admin_verified' && m.member_number) {
        const seq = extractSequence(m.member_number);
        if (seq > 0) used.add(seq);
      }
    });
    let seq = 1;
    while (used.has(seq)) seq++;
    return seq;
  }

  function makeMemberNumber(gen, seq) {
    const cleanGen = String(gen || 'NA').replace(/\s+/g, '');
    return `TMUA-${cleanGen}-${String(seq).padStart(4, '0')}`;
  }

  function syncMemberNumberGeneration(existingNumber, gen, fallbackSeq) {
    const seq = extractSequence(existingNumber) || Number(fallbackSeq) || 1;
    return makeMemberNumber(gen, seq);
  }

  function defaultSeed() {
    const t = nowIso();
    const realMembers = Array.isArray(window.TMUA_REAL_MEMBERS_LOCAL) ? window.TMUA_REAL_MEMBERS_LOCAL : [];
    const maxId = realMembers.reduce((mx, m) => Math.max(mx, Number(m.id) || 0), 0);
    return {
      nextId: maxId + 1,
      members: realMembers.map(m => ({ ...m })),
      audits: [
        {
          time: t,
          action: 'sinkronisasi_data_awal',
          actor: superEmail(),
          detail: `${realMembers.length} data anggota resmi Alumni TMUA UII termuat.`
        }
      ]
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.members) && parsed.members.length > 0) {
          return parsed;
        }
      }
    } catch { /* ignore */ }
    const seed = defaultSeed();
    saveDb(seed);
    return seed;
  }

  function saveDb(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  function pushAudit(db, action, actor, detail) {
    db.audits.unshift({ time: nowIso(), action, actor, detail });
    if (db.audits.length > 300) db.audits.length = 300;
  }

  function normalizeRoles(memberOrEmail) {
    const em = typeof memberOrEmail === 'string'
      ? memberOrEmail.toLowerCase()
      : String(memberOrEmail?.email || '').toLowerCase();
    const existingRoles = (typeof memberOrEmail === 'object' && Array.isArray(memberOrEmail?.roles))
      ? memberOrEmail.roles
      : ['anggota'];
    const set = new Set(existingRoles);
    if (em === superEmail()) {
      set.add('super_admin');
      set.add('admin');
    } else {
      set.add('anggota');
    }
    const ordered = [];
    if (set.has('super_admin')) ordered.push('super_admin');
    if (set.has('admin')) ordered.push('admin');
    if (set.has('anggota')) ordered.push('anggota');
    return ordered;
  }

  function computeStats(members) {
    const counts = { total: members.length, email_pending: 0, email_verified: 0, admin_verified: 0, rejected: 0 };
    const gens = new Set();
    const provs = new Set();
    members.forEach(m => {
      if (counts[m.status] !== undefined) counts[m.status]++;
      if (m.tmua_generation) gens.add(String(m.tmua_generation));
      if (m.province) provs.add(String(m.province));
    });
    return {
      ...counts,
      generations_count: gens.size,
      provinces_count: provs.size
    };
  }

  function groupVerified(members, key) {
    const map = {};
    members.filter(m => m.status === 'admin_verified').forEach(m => {
      const lbl = (m[key] && String(m[key]).trim()) ? String(m[key]).trim() : 'Belum diisi';
      map[lbl] = (map[lbl] || 0) + 1;
    });
    return Object.entries(map)
      .map(([label, total]) => ({ label, total }))
      .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(sess) {
    if (sess) localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
    else localStorage.removeItem(SESSION_KEY);
  }

  const WRITE_ACTIONS = new Set([
    'register_self',
    'update_my_profile',
    'admin_create_member',
    'admin_update_member'
  ]);

  // ==================== LIVE GOOGLE APPS SCRIPT ====================
  async function callLive(action, payload = {}) {
    const cleanPayload = (WRITE_ACTIONS.has(action) && payload && typeof payload === 'object')
      ? normMember({ ...payload })
      : payload;
    const session = getSession();
    const res = await fetch(cfg().APPS_SCRIPT_URL.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        id_token: session?.id_token || cleanPayload.id_token || '',
        payload: cleanPayload
      })
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {
      throw new Error('Respon server tidak valid. Pastikan koneksi layanan aktif.');
    }
    if (!json || json.ok === false) {
      throw new Error(json?.error || 'Terjadi kesalahan saat memproses permintaan.');
    }
    return json.data;
  }

  // ==================== LOCAL DATA ENGINE ====================
  const EDITABLE_PROFILE_FIELDS = [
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

  async function callLocal(action, payload = {}) {
    if (WRITE_ACTIONS.has(action) && payload && typeof payload === 'object') {
      payload = normMember({ ...payload });
    }
    const db = loadDb();
    const session = getSession();
    const actorEmail = (session?.email || '').toLowerCase();
    const actorMember = db.members.find(m => m.email.toLowerCase() === actorEmail);
    const actorRoles = actorEmail === superEmail()
      ? ['super_admin', 'admin']
      : (actorMember ? normalizeRoles(actorMember) : []);
    if (actorEmail === superEmail() && actorMember) actorRoles.push('anggota');
    const isAdmin = actorRoles.includes('admin') || actorRoles.includes('super_admin');
    const isSuper = actorRoles.includes('super_admin');

    switch (action) {
      case 'public_summary': {
        return {
          stats: computeStats(db.members),
          region_top: groupVerified(db.members, 'province').slice(0, 6),
          generations: groupVerified(db.members, 'tmua_generation').slice(0, 6)
        };
      }

      case 'auth_google': {
        let email = String(payload.email || '').trim().toLowerCase();
        let gName = String(payload.name || '').trim();
        let gPic = '';
        // Decode Google ID Token JWT jika menggunakan pop-up resmi Google di mode lokal
        if (!email && payload.id_token && String(payload.id_token).includes('.')) {
          try {
            const b64 = String(payload.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const jsonStr = decodeURIComponent(
              atob(b64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
            );
            const claims = JSON.parse(jsonStr);
            email = String(claims.email || '').trim().toLowerCase();
            gName = String(claims.name || '').trim();
            gPic = String(claims.picture || '').trim();
          } catch {
            throw new Error('Token Google tidak dapat dibaca. Silakan coba masuk ulang.');
          }
        }
        if (!email || !email.includes('@')) throw new Error('Akun Google tidak valid.');
        const existing = db.members.find(m => m.email.toLowerCase() === email);
        if (existing) {
          existing.roles = normalizeRoles(existing);
          saveDb(db);
          return {
            registered: true,
            user: {
              email: existing.email,
              name: existing.full_name,
              picture: existing.photo_url || gPic,
              roles: existing.roles,
              member_id: existing.id,
              status: existing.status
            }
          };
        }
        if (email === superEmail()) {
          return {
            registered: true,
            user: {
              email,
              name: gName || 'Pengurus Pusat Alumni TMUA UII',
              picture: gPic,
              roles: ['super_admin', 'admin'],
              member_id: null,
              status: 'admin_verified'
            }
          };
        }
        const guessName = gName || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        return {
          registered: false,
          user: {
            email,
            name: guessName,
            picture: gPic,
            roles: ['anggota'],
            member_id: null,
            status: 'unregistered'
          }
        };
      }

      case 'register_self': {
        if (!actorEmail) throw new Error('Silakan masuk dengan akun Google terlebih dahulu.');
        if (db.members.some(m => m.email.toLowerCase() === actorEmail)) {
          throw new Error('Email Anda sudah terdaftar dalam basis data alumni.');
        }
        if (!payload.consent) throw new Error('Persetujuan pemrosesan data wajib dicentang.');
        const id = db.nextId++;
        const isSup = actorEmail === superEmail();
        const member = {
          id,
          email: actorEmail,
          consent: true,
          status: isSup ? 'admin_verified' : 'email_verified',
          roles: isSup ? ['super_admin', 'admin', 'anggota'] : ['anggota'],
          member_number: isSup ? makeMemberNumber(payload.tmua_generation, id) : '',
          photo_url: '',
          ktp_url: '',
          rejected_reason: '',
          created_at: nowIso(),
          admin_verified_at: isSup ? nowIso() : ''
        };
        EDITABLE_PROFILE_FIELDS.forEach(k => { member[k] = payload[k] ?? ''; });
        member.is_blood_donor = Boolean(payload.is_blood_donor);
        member.children_count = payload.children_count === '' || payload.children_count === undefined ? null : payload.children_count;

        db.members.unshift(member);
        pushAudit(db, 'pendaftaran_mandiri', actorEmail, `Anggota baru terdaftar: ${member.full_name} (ID #${id})`);
        saveDb(db);
        return member;
      }

      case 'get_my_profile': {
        if (!actorEmail) throw new Error('Sesi tidak aktif.');
        const found = db.members.find(m => m.email.toLowerCase() === actorEmail);
        if (!found) return null;
        found.roles = normalizeRoles(found);
        return found;
      }

      case 'update_my_profile': {
        if (!actorMember) throw new Error('Data anggota tidak ditemukan.');
        EDITABLE_PROFILE_FIELDS.forEach(k => {
          if (payload[k] !== undefined) actorMember[k] = payload[k];
        });
        if (actorMember.status === 'admin_verified' && actorMember.member_number) {
          actorMember.member_number = syncMemberNumberGeneration(actorMember.member_number, actorMember.tmua_generation, actorMember.id);
        }
        pushAudit(db, 'pembaruan_profil_mandiri', actorEmail, `Profil diperbarui oleh anggota #${actorMember.id}`);
        saveDb(db);
        return actorMember;
      }

      case 'upload_my_file': {
        if (!actorMember) throw new Error('Data anggota tidak ditemukan.');
        if (payload.kind === 'photo') actorMember.photo_url = payload.data_url;
        else if (payload.kind === 'ktp') actorMember.ktp_url = payload.data_url;
        pushAudit(db, 'unggah_berkas', actorEmail, `Unggah ${payload.kind === 'photo' ? 'Pas Foto' : 'KTP'} (${payload.filename})`);
        saveDb(db);
        return actorMember;
      }

      case 'admin_list_members': {
        if (!isAdmin) throw new Error('Akses ditolak. Khusus Admin atau Super Admin.');
        let list = db.members.map(m => ({ ...m, roles: normalizeRoles(m) }));
        const q = String(payload.q || '').trim().toLowerCase();
        if (q) {
          list = list.filter(m =>
            [m.full_name, m.email, m.phone, m.city, m.province, m.domicile_district, m.domicile_village, m.member_number, m.job, m.tmua_generation]
              .some(v => String(v || '').toLowerCase().includes(q))
          );
        }
        if (payload.status && payload.status !== 'ALL') list = list.filter(m => m.status === payload.status);
        if (payload.generation && payload.generation !== 'ALL') list = list.filter(m => String(m.tmua_generation) === String(payload.generation));
        if (payload.province && payload.province !== 'ALL') list = list.filter(m => m.province === payload.province);
        return {
          members: list,
          stats: computeStats(db.members),
          generations: [...new Set(db.members.map(m => String(m.tmua_generation || '')).filter(Boolean))].sort(),
          provinces: [...new Set(db.members.map(m => String(m.province || '')).filter(Boolean))].sort()
        };
      }

      case 'admin_get_member': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        const found = db.members.find(m => Number(m.id) === Number(payload.id));
        if (!found) throw new Error('Data anggota tidak ditemukan.');
        return { ...found, roles: normalizeRoles(found) };
      }

      case 'admin_create_member': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        const email = String(payload.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) throw new Error('Format email tidak valid.');
        if (db.members.some(m => m.email.toLowerCase() === email)) {
          throw new Error('Email sudah terdaftar pada anggota lain.');
        }
        const id = db.nextId++;
        const st = payload.status || 'admin_verified';
        const nextSeq = st === 'admin_verified' ? getNextVerifiedSequence(db.members) : 0;
        const member = {
          id,
          email,
          consent: true,
          status: st,
          roles: email === superEmail() ? ['super_admin', 'admin', 'anggota'] : ['anggota'],
          member_number: st === 'admin_verified' ? makeMemberNumber(payload.tmua_generation, nextSeq) : '',
          photo_url: '',
          ktp_url: '',
          rejected_reason: '',
          created_at: nowIso(),
          admin_verified_at: st === 'admin_verified' ? nowIso() : ''
        };
        EDITABLE_PROFILE_FIELDS.forEach(k => { member[k] = payload[k] ?? ''; });
        member.is_blood_donor = Boolean(payload.is_blood_donor);
        member.children_count = payload.children_count === '' || payload.children_count === undefined ? null : payload.children_count;

        db.members.unshift(member);
        pushAudit(db, 'admin_tambah_anggota', actorEmail, `Menambahkan ${member.full_name} (${member.email})`);
        saveDb(db);
        return member;
      }

      case 'admin_update_member': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        const found = db.members.find(m => Number(m.id) === Number(payload.id));
        if (!found) throw new Error('Data anggota tidak ditemukan.');
        if (payload.email) {
          const newEmail = String(payload.email).trim().toLowerCase();
          if (db.members.some(m => m.email.toLowerCase() === newEmail && Number(m.id) !== Number(found.id))) {
            throw new Error('Email sudah digunakan anggota lain.');
          }
          found.email = newEmail;
        }
        const prevNum = String(found.member_number || '').trim();
        const explicitNum = typeof payload.member_number === 'string' ? payload.member_number.trim() : null;
        EDITABLE_PROFILE_FIELDS.forEach(k => {
          if (payload[k] !== undefined) found[k] = payload[k];
        });
        if (payload.status) found.status = payload.status;
        if (found.status === 'admin_verified') {
          if (explicitNum && explicitNum !== prevNum) {
            const dup = db.members.some(m => Number(m.id) !== Number(found.id) && String(m.member_number || '').trim().toUpperCase() === explicitNum.toUpperCase());
            if (dup) throw new Error(`Nomor anggota ${explicitNum} sudah digunakan anggota lain.`);
            found.member_number = explicitNum.toUpperCase();
          } else if (prevNum) {
            found.member_number = syncMemberNumberGeneration(prevNum, found.tmua_generation, found.id);
          } else {
            found.member_number = makeMemberNumber(found.tmua_generation, getNextVerifiedSequence(db.members));
          }
          if (!found.admin_verified_at) found.admin_verified_at = nowIso();
          found.rejected_reason = '';
        }
        pushAudit(db, 'admin_ubah_anggota', actorEmail, `Memperbarui data #${found.id} (${found.full_name})`);
        saveDb(db);
        return found;
      }

      case 'admin_verify_member': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        const found = db.members.find(m => Number(m.id) === Number(payload.id));
        if (!found) throw new Error('Data anggota tidak ditemukan.');
        found.status = 'admin_verified';
        found.rejected_reason = '';
        found.admin_verified_at = nowIso();
        if (!found.member_number) found.member_number = makeMemberNumber(found.tmua_generation, getNextVerifiedSequence(db.members));
        else found.member_number = syncMemberNumberGeneration(found.member_number, found.tmua_generation, found.id);
        pushAudit(db, 'verifikasi_admin', actorEmail, `Menyetujui #${found.id} → ${found.member_number}`);
        saveDb(db);
        return found;
      }

      case 'admin_reject_member': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        const found = db.members.find(m => Number(m.id) === Number(payload.id));
        if (!found) throw new Error('Data anggota tidak ditemukan.');
        if (found.email.toLowerCase() === superEmail()) throw new Error('Akun Super Admin utama tidak dapat ditolak.');
        found.status = 'rejected';
        found.rejected_reason = String(payload.reason || '').trim();
        pushAudit(db, 'tolak_pendaftaran', actorEmail, `Menolak #${found.id}: ${found.rejected_reason}`);
        saveDb(db);
        return found;
      }

      case 'admin_delete_member': {
        if (!isSuper) throw new Error('Penghapusan permanen khusus Super Admin.');
        const idx = db.members.findIndex(m => Number(m.id) === Number(payload.id));
        if (idx === -1) throw new Error('Data anggota tidak ditemukan.');
        if (db.members[idx].email.toLowerCase() === superEmail()) throw new Error('Akun Super Admin utama tidak dapat dihapus.');
        const removed = db.members.splice(idx, 1)[0];
        pushAudit(db, 'hapus_anggota', actorEmail, `Menghapus #${removed.id} (${removed.full_name})`);
        saveDb(db);
        return { deleted: true, id: removed.id };
      }

      case 'superadmin_toggle_admin': {
        if (!isSuper) throw new Error('Hanya Super Admin yang dapat mengatur peran Admin.');
        const found = db.members.find(m => Number(m.id) === Number(payload.id));
        if (!found) throw new Error('Data anggota tidak ditemukan.');
        if (found.email.toLowerCase() === superEmail()) throw new Error('Hak akses Super Admin utama bersifat permanen.');
        const roles = new Set(normalizeRoles(found));
        if (payload.grant) roles.add('admin');
        else roles.delete('admin');
        found.roles = [...roles];
        pushAudit(db, payload.grant ? 'tunjuk_admin' : 'cabut_admin', actorEmail, `${payload.grant ? 'Menunjuk' : 'Mencabut'} Admin: ${found.full_name}`);
        saveDb(db);
        return found;
      }

      case 'admin_reports': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        return {
          stats: computeStats(db.members),
          province: groupVerified(db.members, 'province'),
          city: groupVerified(db.members, 'city'),
          job: groupVerified(db.members, 'job'),
          generation: groupVerified(db.members, 'tmua_generation'),
          education: groupVerified(db.members, 'latest_education')
        };
      }

      case 'admin_audit_logs': {
        if (!isAdmin) throw new Error('Akses ditolak.');
        return db.audits.slice(0, 100);
      }

      default:
        throw new Error(`Aksi tidak dikenal: ${action}`);
    }
  }

  function downloadCsv(members) {
    // Nomor KTP sengaja TIDAK disertakan (hidden)
    const header = [
      'ID', 'No Anggota', 'Nama Lengkap', 'Email', 'No HP', 'Angkatan TMUA', 'Angkatan UII',
      'Negara Domisili', 'Provinsi Domisili', 'Kab/Kota Domisili', 'Kecamatan Domisili', 'Kelurahan/Desa Domisili', 'Alamat Domisili', 'Kode Pos Domisili',
      'Negara KTP', 'Provinsi KTP', 'Kab/Kota KTP', 'Kecamatan KTP', 'Kelurahan/Desa KTP', 'Alamat KTP', 'Kode Pos KTP',
      'Status', 'Peran', 'Program Studi', 'Pendidikan Terakhir', 'Pekerjaan', 'Instansi Utama', 'Bidang Keahlian', 'Golongan Darah', 'Kesanggupan Infak'
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [header.map(esc).join(',')];
    members.forEach(m => {
      rows.push([
        m.id, m.member_number || '', m.full_name, m.email, m.phone, m.tmua_generation, m.uii_generation || '',
        m.domicile_country || 'Indonesia', m.province || '', m.city || '', m.domicile_district || '', m.domicile_village || '', m.domicile_address || '', m.domicile_postal_code || '',
        m.ktp_country || 'Indonesia', m.ktp_province || '', m.ktp_city || '', m.ktp_district || '', m.ktp_village || '', m.ktp_address || '', m.postal_code || '',
        m.status, (m.roles || ['anggota']).join('; '), m.study_program || '',
        m.latest_education || '', m.job || '', m.main_institution || '', m.expertise || '',
        m.blood_type || '', m.infak_commitment || ''
      ].map(esc).join(','));
    });
    const blob = new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data_alumni_tmua_uii_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  window.TMUA_API = {
    isLive,
    getSession,
    setSession,
    call: (action, payload) => (isLive() ? callLive(action, payload) : callLocal(action, payload)),
    downloadCsv
  };
})();
