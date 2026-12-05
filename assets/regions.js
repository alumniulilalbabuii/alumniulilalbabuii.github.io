/**
 * Modul Database Wilayah Indonesia (Provinsi -> Kab/Kota -> Kecamatan -> Kelurahan/Desa)
 * & Wilayah Luar Negeri untuk Portal Alumni TMUA UII.
 *
 * Alur Alamat Domisili:
 *   Pilih Negara terlebih dahulu ->
 *   - Jika "Indonesia": otomatis tampil pilihan Provinsi -> Kab/Kota -> Kecamatan -> Kelurahan/Desa.
 *   - Jika negara lain: otomatis tampil format Negara Bagian/Wilayah, Kota, Alamat Lengkap, Kode Pos.
 *
 * Sumber data Indonesia: Database Kemendagri (emsifa/api-wilayah-indonesia)
 * dengan mirror CDN otomatis, cache memori, & fallback 38 provinsi.
 */
(() => {
  'use strict';

  const ENDPOINTS = [
    'https://www.emsifa.com/api-wilayah-indonesia/api',
    'https://cdn.jsdelivr.net/gh/emsifa/api-wilayah-indonesia@master/static/api'
  ];

  const cache = new Map();

  const COUNTRIES = [
    'Indonesia',
    'Arab Saudi',
    'Malaysia',
    'Singapura',
    'Jepang',
    'Australia',
    'Amerika Serikat',
    'Inggris',
    'Jerman',
    'Belanda',
    'Mesir',
    'Turki',
    'Uni Emirat Arab',
    'Qatar',
    'Kuwait',
    'Korea Selatan',
    'Kanada',
    'Brunei Darussalam',
    'Perancis',
    'Swiss',
    'Selandia Baru',
    'Taiwan',
    'Tiongkok',
    'Hong Kong',
    'Yordania',
    'Maroko',
    'Negara Lainnya'
  ];

  const FALLBACK_PROVINCES = [
    { id: '11', name: 'Aceh' }, { id: '12', name: 'Sumatera Utara' }, { id: '13', name: 'Sumatera Barat' },
    { id: '14', name: 'Riau' }, { id: '15', name: 'Jambi' }, { id: '16', name: 'Sumatera Selatan' },
    { id: '17', name: 'Bengkulu' }, { id: '18', name: 'Lampung' }, { id: '19', name: 'Kepulauan Bangka Belitung' },
    { id: '21', name: 'Kepulauan Riau' }, { id: '31', name: 'DKI Jakarta' }, { id: '32', name: 'Jawa Barat' },
    { id: '33', name: 'Jawa Tengah' }, { id: '34', name: 'DI Yogyakarta' }, { id: '35', name: 'Jawa Timur' },
    { id: '36', name: 'Banten' }, { id: '51', name: 'Bali' }, { id: '52', name: 'Nusa Tenggara Barat' },
    { id: '53', name: 'Nusa Tenggara Timur' }, { id: '61', name: 'Kalimantan Barat' },
    { id: '62', name: 'Kalimantan Tengah' }, { id: '63', name: 'Kalimantan Selatan' },
    { id: '64', name: 'Kalimantan Timur' }, { id: '65', name: 'Kalimantan Utara' },
    { id: '71', name: 'Sulawesi Utara' }, { id: '72', name: 'Sulawesi Tengah' },
    { id: '73', name: 'Sulawesi Selatan' }, { id: '74', name: 'Sulawesi Tenggara' },
    { id: '75', name: 'Gorontalo' }, { id: '76', name: 'Sulawesi Barat' }, { id: '81', name: 'Maluku' },
    { id: '82', name: 'Maluku Utara' }, { id: '91', name: 'Papua' }, { id: '92', name: 'Papua Barat' }
  ];

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const UPPER_KEEP = new Set([
    'DKI', 'DI', 'DIY', 'RT', 'RW', 'KM', 'PT', 'CV', 'UD', 'RS', 'RSUD', 'RSU',
    'UII', 'UNS', 'UGM', 'ITB', 'UI', 'UNY', 'UNDIP', 'UNAIR', 'IPB', 'ITS',
    'BUMN', 'BUMD', 'PNS', 'ASN', 'TNI', 'POLRI', 'BSI', 'BRI', 'BNI', 'BCA',
    'BTN', 'BPD', 'QRIS', 'IT', 'HRD', 'CEO', 'CTO', 'CFO', 'SD', 'SMP', 'SMA',
    'SMK', 'MI', 'MTS', 'MA', 'D3', 'D4', 'S1', 'S2', 'S3', 'TMUA', 'ATMU',
    'KUA', 'BPJS', 'BPS', 'BMKG', 'BRIN', 'JIH', 'KH',
    'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
    'USA', 'UK', 'UAE', 'KSA', 'SH', 'ST', 'SE', 'MM', 'MT', 'MH'
  ]);

  const TITLE_EXACT = {
    'dr.': 'Dr.', 'drg.': 'drg.', 'prof.': 'Prof.', 'ir.': 'Ir.',
    'drs.': 'Drs.', 'dra.': 'Dra.', 'h.': 'H.', 'hj.': 'Hj.', 'kh.': 'KH.', 'k.h.': 'K.H.',
    's.t.': 'S.T.', 's.t': 'S.T.', 's.kom.': 'S.Kom.', 's.kom': 'S.Kom.',
    's.e.': 'S.E.', 's.e': 'S.E.', 's.h.': 'S.H.', 's.h': 'S.H.',
    's.si.': 'S.Si.', 's.si': 'S.Si.', 's.psi.': 'S.Psi.', 's.psi': 'S.Psi.',
    's.pd.': 'S.Pd.', 's.pd': 'S.Pd.', 's.sos.': 'S.Sos.', 's.ag.': 'S.Ag.',
    's.ip.': 'S.IP.', 's.farm.': 'S.Farm.', 's.ked.': 'S.Ked.', 's.ak.': 'S.Ak.',
    's.ars.': 'S.Ars.', 's.p.': 'S.P.', 's.pt.': 'S.Pt.', 's.tp.': 'S.TP.',
    's.hum.': 'S.Hum.', 's.fil.': 'S.Fil.', 's.stat.': 'S.Stat.', 's.gz.': 'S.Gz.',
    'm.eng.': 'M.Eng.', 'm.eng': 'M.Eng.', 'm.kom.': 'M.Kom.', 'm.kom': 'M.Kom.',
    'm.sc.': 'M.Sc.', 'm.sc': 'M.Sc.', 'm.si.': 'M.Si.', 'm.si': 'M.Si.',
    'm.t.': 'M.T.', 'm.t': 'M.T.', 'm.m.': 'M.M.', 'm.m': 'M.M.',
    'm.h.': 'M.H.', 'm.h': 'M.H.', 'm.a.': 'M.A.', 'm.b.a.': 'M.B.A.', 'mba': 'M.B.A.',
    'm.pd.': 'M.Pd.', 'm.kes.': 'M.Kes.', 'm.kn.': 'M.Kn.', 'm.psi.': 'M.Psi.',
    'm.ak.': 'M.Ak.', 'm.ag.': 'M.Ag.', 'm.phil.': 'M.Phil.', 'm.arch.': 'M.Arch.',
    'ph.d.': 'Ph.D.', 'ph.d': 'Ph.D.', 'phd': 'Ph.D.', 'apt.': 'Apt.', 'ns.': 'Ns.',
    'jl.': 'Jl.', 'jln.': 'Jl.', 'no.': 'No.', 'gg.': 'Gg.', 'kab.': 'Kab.',
    'kec.': 'Kec.', 'kel.': 'Kel.', 'ds.': 'Ds.', 'rt.': 'RT', 'rw.': 'RW',
    'km.': 'KM', 'kav.': 'Kav.', 'perum.': 'Perum.'
  };

  const LOWER_MID = new Set(['bin', 'binti', 'di', 'ke', 'dari', 'dan', 'yang', 'of', 'al']);

  function smartTitleWord(word, isFirst, isPerson = false) {
    if (!word) return '';
    const m = word.match(/^([("'\[]*)(.*?)([)"'\].,;:/]*)$/);
    if (!m) return word;
    const [, lead, core, trail] = m;
    const withDot = (core + (trail.startsWith('.') ? '.' : '')).toLowerCase();
    if (TITLE_EXACT[withDot]) {
      const restTrail = trail.startsWith('.') ? trail.slice(1) : trail;
      if (withDot === 'dr.' && core === 'dr') return `${lead}dr.${restTrail}`;
      return `${lead}${TITLE_EXACT[withDot]}${restTrail}`;
    }
    const lowCore = core.toLowerCase();
    if (TITLE_EXACT[lowCore]) return `${lead}${TITLE_EXACT[lowCore]}${trail}`;
    if (core.includes('/')) {
      return lead + core.split('/').map((p, i) => smartTitleWord(p, i === 0, isPerson)).join('/') + trail;
    }
    if (core.includes('-')) {
      return lead + core.split('-').map((p, i) => smartTitleWord(p, i === 0, isPerson)).join('-') + trail;
    }
    const upCore = core.toUpperCase();
    if (UPPER_KEEP.has(upCore) && !(isPerson && (upCore === 'MA' || upCore === 'DI' || upCore === 'I'))) {
      return `${lead}${upCore}${trail}`;
    }
    if (/^(RT|RW|KM)\d+$/.test(upCore)) return `${lead}${upCore}${trail}`;
    if (!isFirst && LOWER_MID.has(lowCore)) return `${lead}${lowCore}${trail}`;
    if (core.includes('.')) {
      const fixed = core.split('.').map(p => p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : '').join('.');
      return `${lead}${fixed}${trail}`;
    }
    if (!core) return word;
    return `${lead}${core[0].toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
  }

  function formatTitleCase(raw, isPerson = false) {
    let s = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!s) return '';
    const up = s.toUpperCase();
    if (up === 'DI YOGYAKARTA' || up === 'DAERAH ISTIMEWA YOGYAKARTA') return 'DI Yogyakarta';
    if (up === 'DKI JAKARTA') return 'DKI Jakarta';
    if (up === 'NANGGROE ACEH DARUSSALAM') return 'Aceh';
    s = s.replace(/\s*\/\s*/g, ' / ');
    let out = s.split(' ').map((w, idx) => smartTitleWord(w, idx === 0, isPerson)).join(' ');
    out = out.replace(/\bDi Yogyakarta\b/g, 'DI Yogyakarta').replace(/\bDki Jakarta\b/g, 'DKI Jakarta');
    return out;
  }

  function formatRegionName(raw) {
    return formatTitleCase(raw, false);
  }

  const PERSON_FIELDS = ['full_name', 'spouse_name'];
  const PLACE_TEXT_FIELDS = [
    'domicile_country', 'province', 'city', 'domicile_district', 'domicile_village', 'domicile_address',
    'ktp_country', 'ktp_province', 'ktp_city', 'ktp_district', 'ktp_village', 'ktp_address',
    'study_program', 'job', 'main_institution', 'expertise', 'side_job', 'marital_status'
  ];

  function normalizeMemberFields(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    PERSON_FIELDS.forEach(k => {
      if (typeof obj[k] === 'string' && obj[k].trim() && obj[k] !== 'ALL') obj[k] = formatTitleCase(obj[k], true);
    });
    PLACE_TEXT_FIELDS.forEach(k => {
      if (typeof obj[k] === 'string' && obj[k].trim() && obj[k] !== 'ALL') obj[k] = formatTitleCase(obj[k], false);
    });
    return obj;
  }

  function normMatch(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/^(kabupaten|kab\.?|kota|kecamatan|kec\.?|kelurahan|kel\.?|desa)\s+/i, '')
      .replace(/[^a-z0-9]/g, '');
  }

  async function fetchJson(relPath) {
    if (cache.has(relPath)) return cache.get(relPath);
    for (const base of ENDPOINTS) {
      try {
        const res = await fetch(`${base}/${relPath}`);
        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data)) {
          const normalized = data.map(item => ({ id: String(item.id), name: formatRegionName(item.name) }));
          cache.set(relPath, normalized);
          return normalized;
        }
      } catch {
        // Coba mirror berikutnya
      }
    }
    return null;
  }

  async function getProvinces() {
    return (await fetchJson('provinces.json')) || FALLBACK_PROVINCES;
  }

  async function getRegencies(provinceId) {
    if (!provinceId) return [];
    return (await fetchJson(`regencies/${provinceId}.json`)) || [];
  }

  async function getDistricts(regencyId) {
    if (!regencyId) return [];
    return (await fetchJson(`districts/${regencyId}.json`)) || [];
  }

  async function getVillages(districtId) {
    if (!districtId) return [];
    return (await fetchJson(`villages/${districtId}.json`)) || [];
  }

  /**
   * Render blok alamat (Domisili atau KTP).
   * - Domisili: Pilih Negara terlebih dahulu ("Indonesia" -> Provinsi..Desa; negara lain -> format Luar Negeri).
   * - KTP: Wilayah Indonesia sampai tingkat Desa + opsi "Sama dengan Alamat Domisili" (dan tetap bisa ganti negara bila diperlukan).
   */
  function renderAddressBlock(prefix, title, initial = {}, options = {}) {
    const isDom = prefix === 'dom';
    const rawCountry = String(initial.country || '').trim();
    const countryType = (initial.countryType === 'LN' || (rawCountry && rawCountry.toLowerCase() !== 'indonesia')) ? 'LN' : 'ID';
    const country = countryType === 'ID' ? 'Indonesia' : (rawCountry || 'Arab Saudi');
    const province = initial.province || '';
    const city = initial.city || '';
    const district = initial.district || '';
    const village = initial.village || '';
    const address = initial.address || '';
    const postal = initial.postal || '';
    const reqAttr = options.required ? 'required' : '';
    const reqMark = options.required ? '<span class="req">*</span>' : '';

    const fieldNames = isDom ? {
      type: 'domicile_country_type',
      country: 'domicile_country',
      province: 'province',
      city: 'city',
      district: 'domicile_district',
      village: 'domicile_village',
      address: 'domicile_address',
      postal: 'domicile_postal_code'
    } : {
      type: 'ktp_country_type',
      country: 'ktp_country',
      province: 'ktp_province',
      city: 'ktp_city',
      district: 'ktp_district',
      village: 'ktp_village',
      address: 'ktp_address',
      postal: 'postal_code'
    };

    const selectedCountryOpt = COUNTRIES.includes(country) ? country : 'Negara Lainnya';

    return `
      <div class="address-block full" data-addr-prefix="${prefix}"
           data-init-province="${esc(province)}"
           data-init-city="${esc(city)}"
           data-init-district="${esc(district)}"
           data-init-village="${esc(village)}">
        <div class="address-block-head">
          <div class="address-block-title">${esc(title)}</div>
          ${options.showCopyFromDom ? `
            <label class="copy-dom-check">
              <input type="checkbox" id="${prefix}_copy_dom" onchange="window.TMUA_REGIONS.copyDomToKtp(this)">
              <span>Sama dengan Alamat Domisili</span>
            </label>
          ` : ''}
        </div>

        <input type="hidden" name="${fieldNames.type}" id="${prefix}_country_type" value="${countryType}">
        <input type="hidden" name="${fieldNames.country}" id="${prefix}_country_val" value="${esc(country)}">
        <input type="hidden" name="${fieldNames.province}" id="${prefix}_province_val" value="${esc(province)}">
        <input type="hidden" name="${fieldNames.city}" id="${prefix}_city_val" value="${esc(city)}">
        <input type="hidden" name="${fieldNames.district}" id="${prefix}_district_val" value="${esc(district)}">
        <input type="hidden" name="${fieldNames.village}" id="${prefix}_village_val" value="${esc(village)}">

        <!-- Langkah 1: Pilih Negara Terlebih Dahulu -->
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field-group ${selectedCountryOpt === 'Negara Lainnya' ? '' : 'full'}">
            <label class="field-label">Negara ${reqMark}</label>
            <select id="${prefix}_country_select" ${reqAttr} onchange="window.TMUA_REGIONS.onCountryChange('${prefix}')">
              ${COUNTRIES.map(c => `<option value="${esc(c)}" ${selectedCountryOpt === c ? 'selected' : ''}>${esc(c)}${c === 'Indonesia' ? ' (Provinsi s.d. Kelurahan/Desa)' : ''}</option>`).join('')}
            </select>
          </div>
          <div class="field-group" id="${prefix}_country_other_wrap" style="display:${selectedCountryOpt === 'Negara Lainnya' ? 'flex' : 'none'};">
            <label class="field-label">Nama Negara Lainnya ${reqMark}</label>
            <input type="text" id="${prefix}_country_other" value="${esc(selectedCountryOpt === 'Negara Lainnya' ? country : '')}" placeholder="Tulis nama negara" oninput="window.TMUA_REGIONS.onOverseasChange('${prefix}')">
          </div>
        </div>

        <!-- Panel Wilayah Indonesia (Cascading Provinsi -> Kab/Kota -> Kecamatan -> Kelurahan/Desa) -->
        <div id="${prefix}_panel_id" class="form-grid" style="display:${countryType === 'ID' ? 'grid' : 'none'};">
          <div class="field-group">
            <label class="field-label">Provinsi ${reqMark}</label>
            <select id="${prefix}_id_province" ${countryType === 'ID' ? reqAttr : ''} onchange="window.TMUA_REGIONS.onProvinceChange('${prefix}')">
              <option value="">Memuat daftar provinsi...</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Kabupaten / Kota ${reqMark}</label>
            <select id="${prefix}_id_city" ${countryType === 'ID' ? reqAttr : ''} disabled onchange="window.TMUA_REGIONS.onCityChange('${prefix}')">
              <option value="">— Pilih Provinsi terlebih dahulu —</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Kecamatan</label>
            <select id="${prefix}_id_district" disabled onchange="window.TMUA_REGIONS.onDistrictChange('${prefix}')">
              <option value="">— Pilih Kab/Kota terlebih dahulu —</option>
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">Kelurahan / Desa</label>
            <select id="${prefix}_id_village" disabled onchange="window.TMUA_REGIONS.onVillageChange('${prefix}')">
              <option value="">— Pilih Kecamatan terlebih dahulu —</option>
            </select>
          </div>
        </div>

        <!-- Panel Wilayah Luar Negeri -->
        <div id="${prefix}_panel_ln" class="form-grid" style="display:${countryType === 'LN' ? 'grid' : 'none'};">
          <div class="field-group">
            <label class="field-label">Negara Bagian / Provinsi / Wilayah</label>
            <input type="text" id="${prefix}_ln_province" value="${esc(countryType === 'LN' ? province : '')}" placeholder="Contoh: Riyadh / Selangor / Tokyo" oninput="window.TMUA_REGIONS.onOverseasChange('${prefix}')">
          </div>
          <div class="field-group">
            <label class="field-label">Kota ${reqMark}</label>
            <input type="text" id="${prefix}_ln_city" value="${esc(countryType === 'LN' ? city : '')}" ${countryType === 'LN' ? reqAttr : ''} placeholder="Contoh: Riyadh / Kuala Lumpur / Melbourne" oninput="window.TMUA_REGIONS.onOverseasChange('${prefix}')">
          </div>
        </div>

        <!-- Detail Jalan & Kode Pos -->
        <div class="form-grid" style="margin-top:12px;">
          <div class="field-group">
            <label class="field-label">Detail Alamat (Jalan, No. Rumah, RT/RW / Blok)</label>
            <input type="text" name="${fieldNames.address}" id="${prefix}_address_input" value="${esc(address)}" placeholder="Contoh: Jl. Kaliurang KM 14,5 RT 02/RW 05">
          </div>
          <div class="field-group">
            <label class="field-label">Kode Pos</label>
            <input type="text" name="${fieldNames.postal}" id="${prefix}_postal_input" value="${esc(postal)}" placeholder="Contoh: 55584" maxlength="12">
          </div>
        </div>
      </div>
    `;
  }

  function populateSelect(el, items, placeholder, matchText = '') {
    if (!el) return null;
    const targetNorm = normMatch(matchText);
    let matchedItem = null;
    const opts = [`<option value="">${placeholder}</option>`];

    items.forEach(it => {
      let isMatch = false;
      if (targetNorm) {
        const curNorm = normMatch(it.name);
        if (curNorm === targetNorm || (targetNorm.length >= 4 && (curNorm.includes(targetNorm) || targetNorm.includes(curNorm)))) {
          isMatch = true;
          matchedItem = it;
        }
      }
      opts.push(`<option value="${esc(it.id)}" data-name="${esc(it.name)}" ${isMatch ? 'selected' : ''}>${esc(it.name)}</option>`);
    });

    if (matchText && !matchedItem) {
      opts.push(`<option value="__custom__" data-name="${esc(matchText)}" selected>${esc(matchText)}</option>`);
    }

    el.innerHTML = opts.join('');
    el.disabled = false;
    return matchedItem;
  }

  async function initBlock(prefix) {
    const block = document.querySelector(`[data-addr-prefix="${prefix}"]`);
    if (!block) return;

    const initProv = block.dataset.initProvince || '';
    const initCity = block.dataset.initCity || '';
    const initDist = block.dataset.initDistrict || '';
    const initVill = block.dataset.initVillage || '';

    const provSel = document.getElementById(`${prefix}_id_province`);
    const provinces = await getProvinces();
    const matchedProv = populateSelect(provSel, provinces, '— Pilih Provinsi —', initProv);

    if (matchedProv) {
      await loadCities(prefix, matchedProv.id, initCity, initDist, initVill);
    } else if (initCity) {
      const citySel = document.getElementById(`${prefix}_id_city`);
      populateSelect(citySel, [], '— Pilih Kab/Kota —', initCity);
    }
  }

  async function loadCities(prefix, provId, matchCity = '', matchDist = '', matchVill = '') {
    const citySel = document.getElementById(`${prefix}_id_city`);
    const distSel = document.getElementById(`${prefix}_id_district`);
    const villSel = document.getElementById(`${prefix}_id_village`);
    if (!citySel) return;

    citySel.innerHTML = '<option value="">Memuat Kab/Kota...</option>';
    citySel.disabled = true;
    if (distSel) { distSel.innerHTML = '<option value="">— Pilih Kab/Kota terlebih dahulu —</option>'; distSel.disabled = true; }
    if (villSel) { villSel.innerHTML = '<option value="">— Pilih Kecamatan terlebih dahulu —</option>'; villSel.disabled = true; }

    if (!provId || provId === '__custom__') return;

    const cities = await getRegencies(provId);
    const matchedCity = populateSelect(citySel, cities, '— Pilih Kabupaten / Kota —', matchCity);
    if (matchedCity) {
      await loadDistricts(prefix, matchedCity.id, matchDist, matchVill);
    }
  }

  async function loadDistricts(prefix, cityId, matchDist = '', matchVill = '') {
    const distSel = document.getElementById(`${prefix}_id_district`);
    const villSel = document.getElementById(`${prefix}_id_village`);
    if (!distSel) return;

    distSel.innerHTML = '<option value="">Memuat Kecamatan...</option>';
    distSel.disabled = true;
    if (villSel) { villSel.innerHTML = '<option value="">— Pilih Kecamatan terlebih dahulu —</option>'; villSel.disabled = true; }

    if (!cityId || cityId === '__custom__') return;

    const districts = await getDistricts(cityId);
    const matchedDist = populateSelect(distSel, districts, '— Pilih Kecamatan —', matchDist);
    if (matchedDist) {
      await loadVillages(prefix, matchedDist.id, matchVill);
    }
  }

  async function loadVillages(prefix, distId, matchVill = '') {
    const villSel = document.getElementById(`${prefix}_id_village`);
    if (!villSel) return;

    villSel.innerHTML = '<option value="">Memuat Kelurahan / Desa...</option>';
    villSel.disabled = true;
    if (!distId || distId === '__custom__') return;

    const villages = await getVillages(distId);
    populateSelect(villSel, villages, '— Pilih Kelurahan / Desa —', matchVill);
  }

  function selectedOptionName(sel) {
    if (!sel || sel.selectedIndex < 0) return '';
    const opt = sel.options[sel.selectedIndex];
    return opt?.dataset?.name || '';
  }

  function syncHiddenFromId(prefix) {
    const setH = (suffix, val) => { const el = document.getElementById(`${prefix}_${suffix}`); if (el) el.value = val || ''; };
    setH('country_type', 'ID');
    setH('country_val', 'Indonesia');
    setH('province_val', selectedOptionName(document.getElementById(`${prefix}_id_province`)));
    setH('city_val', selectedOptionName(document.getElementById(`${prefix}_id_city`)));
    setH('district_val', selectedOptionName(document.getElementById(`${prefix}_id_district`)));
    setH('village_val', selectedOptionName(document.getElementById(`${prefix}_id_village`)));
  }

  function onCountryChange(prefix) {
    const sel = document.getElementById(`${prefix}_country_select`);
    const val = sel?.value || 'Indonesia';
    const isId = val === 'Indonesia';
    const isOther = val === 'Negara Lainnya';

    const countryGroup = sel?.closest('.field-group');
    if (countryGroup) countryGroup.classList.toggle('full', !isOther);

    const otherWrap = document.getElementById(`${prefix}_country_other_wrap`);
    if (otherWrap) otherWrap.style.display = isOther ? 'flex' : 'none';

    document.getElementById(`${prefix}_country_type`).value = isId ? 'ID' : 'LN';
    document.getElementById(`${prefix}_panel_id`).style.display = isId ? 'grid' : 'none';
    document.getElementById(`${prefix}_panel_ln`).style.display = isId ? 'none' : 'grid';

    const isDom = prefix === 'dom';
    const idProv = document.getElementById(`${prefix}_id_province`);
    const idCity = document.getElementById(`${prefix}_id_city`);
    const lnCity = document.getElementById(`${prefix}_ln_city`);
    const otherInp = document.getElementById(`${prefix}_country_other`);

    if (isDom) {
      if (idProv) idProv.required = isId;
      if (idCity) idCity.required = isId;
      if (lnCity) lnCity.required = !isId;
      if (otherInp) otherInp.required = isOther;
    }

    if (isId) syncHiddenFromId(prefix);
    else onOverseasChange(prefix);
  }

  function onOverseasChange(prefix) {
    const sel = document.getElementById(`${prefix}_country_select`);
    const otherInp = document.getElementById(`${prefix}_country_other`);
    const isOther = sel && sel.value === 'Negara Lainnya';
    const country = isOther ? (otherInp?.value?.trim() || 'Luar Negeri') : (sel?.value || '');
    const prov = document.getElementById(`${prefix}_ln_province`)?.value?.trim() || '';
    const city = document.getElementById(`${prefix}_ln_city`)?.value?.trim() || '';

    document.getElementById(`${prefix}_country_type`).value = 'LN';
    document.getElementById(`${prefix}_country_val`).value = country;
    document.getElementById(`${prefix}_province_val`).value = prov || country;
    document.getElementById(`${prefix}_city_val`).value = city;
    document.getElementById(`${prefix}_district_val`).value = '';
    document.getElementById(`${prefix}_village_val`).value = '';
  }

  async function copyDomToKtp(checkbox) {
    if (!checkbox || !checkbox.checked) return;
    const domSelVal = document.getElementById('dom_country_select')?.value || 'Indonesia';
    const ktpSel = document.getElementById('ktp_country_select');
    if (ktpSel) ktpSel.value = domSelVal;
    onCountryChange('ktp');

    if (domSelVal === 'Indonesia') {
      const ktpBlock = document.querySelector('[data-addr-prefix="ktp"]');
      if (ktpBlock) {
        ktpBlock.dataset.initProvince = document.getElementById('dom_province_val')?.value || '';
        ktpBlock.dataset.initCity = document.getElementById('dom_city_val')?.value || '';
        ktpBlock.dataset.initDistrict = document.getElementById('dom_district_val')?.value || '';
        ktpBlock.dataset.initVillage = document.getElementById('dom_village_val')?.value || '';
        await initBlock('ktp');
        syncHiddenFromId('ktp');
      }
    } else {
      const copyVal = (src, dst) => {
        const s = document.getElementById(src);
        const d = document.getElementById(dst);
        if (s && d) d.value = s.value;
      };
      copyVal('dom_country_other', 'ktp_country_other');
      copyVal('dom_ln_province', 'ktp_ln_province');
      copyVal('dom_ln_city', 'ktp_ln_city');
      onOverseasChange('ktp');
    }

    const domAddr = document.getElementById('dom_address_input')?.value || '';
    const ktpAddr = document.getElementById('ktp_address_input');
    if (ktpAddr) ktpAddr.value = domAddr;

    const domPost = document.getElementById('dom_postal_input')?.value || '';
    const ktpPost = document.getElementById('ktp_postal_input');
    if (ktpPost) ktpPost.value = domPost;
  }

  function formatFullAddress(m, kind = 'dom') {
    const isDom = kind === 'dom';
    const type = isDom ? (m.domicile_country_type || 'ID') : (m.ktp_country_type || 'ID');
    const addr = formatTitleCase(isDom ? (m.domicile_address || '') : (m.ktp_address || ''), false);
    const vill = formatTitleCase(isDom ? (m.domicile_village || '') : (m.ktp_village || ''), false);
    const dist = formatTitleCase(isDom ? (m.domicile_district || '') : (m.ktp_district || ''), false);
    const city = formatTitleCase(isDom ? (m.city || '') : (m.ktp_city || ''), false);
    const prov = formatTitleCase(isDom ? (m.province || '') : (m.ktp_province || ''), false);
    const country = formatTitleCase(isDom ? (m.domicile_country || 'Indonesia') : (m.ktp_country || 'Indonesia'), false);
    const postal = isDom ? (m.domicile_postal_code || '') : (m.postal_code || '');

    const parts = [];
    if (addr) parts.push(addr);
    if (type === 'ID') {
      if (vill) parts.push('Desa/Kel. ' + vill);
      if (dist) parts.push('Kec. ' + dist);
      if (city) parts.push(city);
      if (prov) parts.push(prov);
      if (postal) parts.push(postal);
    } else {
      if (city) parts.push(city);
      if (prov && prov !== country) parts.push(prov);
      if (country) parts.push(country);
      if (postal) parts.push(postal);
    }
    return parts.join(', ') || '-';
  }

  window.TMUA_REGIONS = {
    formatTitleCase,
    normalizeMemberFields,
    renderAddressBlock,
    initAllBlocks: async () => {
      const blocks = document.querySelectorAll('[data-addr-prefix]');
      for (const b of blocks) {
        await initBlock(b.dataset.addrPrefix);
      }
    },
    onCountryChange,
    onProvinceChange: async (prefix) => {
      const sel = document.getElementById(`${prefix}_id_province`);
      syncHiddenFromId(prefix);
      await loadCities(prefix, sel?.value || '');
      syncHiddenFromId(prefix);
    },
    onCityChange: async (prefix) => {
      const sel = document.getElementById(`${prefix}_id_city`);
      syncHiddenFromId(prefix);
      await loadDistricts(prefix, sel?.value || '');
      syncHiddenFromId(prefix);
    },
    onDistrictChange: async (prefix) => {
      const sel = document.getElementById(`${prefix}_id_district`);
      syncHiddenFromId(prefix);
      await loadVillages(prefix, sel?.value || '');
      syncHiddenFromId(prefix);
    },
    onVillageChange: (prefix) => {
      syncHiddenFromId(prefix);
    },
    onOverseasChange,
    copyDomToKtp,
    formatFullAddress
  };
})();
