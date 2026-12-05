(() => {
  'use strict';

  const I = window.TMUA_ICONS;
  const R = window.TMUA_REGIONS;
  const API = window.TMUA_API;
  const CFG = window.TMUA_CONFIG || {};

  const ROLE_LABELS = {
    super_admin: 'Super Admin',
    admin: 'Admin',
    anggota: 'Anggota'
  };

  const STATUS_META = {
    admin_verified: { cls: 'admin_verified', label: 'Anggota Terverifikasi' },
    email_verified: { cls: 'email_verified', label: 'Menunggu Verifikasi Admin' },
    email_pending: { cls: 'email_pending', label: 'Menunggu Verifikasi Email' },
    rejected: { cls: 'rejected', label: 'Ditolak' }
  };

  const state = {
    session: API.getSession(),
    activeMode: 'anggota',
    activePage: 'status_saya',
    sidebarCollapsed: localStorage.getItem('tmua_gh_sidebar') === '1',
    publicSummary: null,
    myProfile: null,
    adminData: { members: [], stats: {}, generations: [], provinces: [] },
    adminFilters: { q: '', status: 'ALL', generation: 'ALL', province: 'ALL' },
    reports: null,
    audits: [],
    editingMemberId: null
  };

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map(p => p[0].toUpperCase()).join('') || 'TA');
  }

  function statusBadge(status) {
    const m = STATUS_META[status] || STATUS_META.email_pending;
    return `<span class="status-pill ${m.cls}"><span class="status-dot"></span>${m.label}</span>`;
  }

  function roleBadge(role) {
    return `<span class="role-badge ${esc(role)}">${esc(ROLE_LABELS[role] || role)}</span>`;
  }

  function showToast(message, type = 'success') {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : ''}`;
    el.innerHTML = `${type === 'error' ? I.xCircle('ico-sm') : I.checkCircle('ico-sm')}<span>${esc(message)}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(20px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3500);
  }

  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  function resolveInitialMode(user) {
    const roles = user?.roles || ['anggota'];
    if (roles.includes('super_admin')) return 'super_admin';
    if (roles.includes('admin')) return 'admin';
    return 'anggota';
  }

  function defaultPageForMode(mode) {
    if (mode === 'super_admin' || mode === 'admin') return 'anggota_crud';
    return 'status_saya';
  }

  // ==================== CLEAN RELEASE LOGIN MODAL (PURE GOOGLE POP-UP LIKE STARTIKA) ====================
  function openLoginModal(intent = 'login') {
    const root = document.getElementById('modalRoot');
    const hasGoogleClient = Boolean((CFG.GOOGLE_CLIENT_ID || '').trim());

    root.innerHTML = `
      <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
        <div class="modal-dialog sm">
          <div class="modal-head hero">
            <div style="display:flex;align-items:center;gap:12px;">
              <img src="assets/logo-atmua.jpg" alt="Logo ATMU" class="brand-logo-img sm">
              <div>
                <h3 style="color:#fff;">${intent === 'register' ? 'Daftar dengan Google' : 'Masuk dengan Google'}</h3>
                <div style="font-size:11.5px;color:rgba(235,247,240,0.9);margin-top:2px;">Peran (Anggota, Admin, atau Super Admin) dikenali otomatis.</div>
              </div>
            </div>
            <button type="button" class="icon-btn" style="background:rgba(255,255,255,0.16);border-color:rgba(255,255,255,0.28);color:#fff;" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button>
          </div>
          <div class="modal-body">
            ${hasGoogleClient ? `
              <div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:20px 6px;">
                <div id="gisButtonSlot" style="min-height:44px;display:flex;align-items:center;justify-content:center;"></div>
                <p id="gisStatusText" style="margin:0;font-size:12px;color:#6b7280;text-align:center;line-height:1.55;">
                  Klik tombol di atas untuk memilih akun Google Anda melalui jendela resmi Google.
                </p>
              </div>
            ` : `
              <div style="padding:14px 4px;display:flex;flex-direction:column;gap:12px;">
                <div class="alert warning" style="margin-bottom:0;">
                  ${I.alert('ico')}
                  <div>
                    <strong>Layanan Masuk dengan Google belum terhubung.</strong><br>
                    Isi <code>GOOGLE_CLIENT_ID</code> pada <code>assets/config.js</code> untuk menampilkan pop-up resmi <strong>Masuk dengan Google</strong>.
                  </div>
                </div>
              </div>
            `}
            <div style="text-align:center;padding-top:12px;border-top:1px solid #f3f4f6;font-size:11.5px;color:#6b7280;line-height:1.5;">
              Akun yang sudah terdaftar otomatis masuk ke dasbor sesuai perannya. Alumni baru akan langsung diarahkan ke formulir pendaftaran anggota.
            </div>
          </div>
        </div>
      </div>
    `;

    if (hasGoogleClient) initGoogleSignInButton();
  }

  function initGoogleSignInButton() {
    const slot = document.getElementById('gisButtonSlot');
    if (!slot) return;
    const renderBtn = () => {
      if (!window.google?.accounts?.id) {
        setTimeout(renderBtn, 250);
        return;
      }
      window.google.accounts.id.initialize({
        client_id: CFG.GOOGLE_CLIENT_ID.trim(),
        callback: async (response) => {
          const statusEl = document.getElementById('gisStatusText');
          if (statusEl) statusEl.textContent = 'Memverifikasi akun Google Anda...';
          try {
            await completeGoogleAuth({ id_token: response.credential });
          } catch (err) {
            showToast(err.message, 'error');
            if (statusEl) statusEl.textContent = err.message;
          }
        }
      });
      slot.innerHTML = '';
      window.google.accounts.id.renderButton(slot, {
        theme: 'filled_blue',
        size: 'large',
        shape: 'pill',
        width: 340,
        text: 'signin_with',
        locale: 'id'
      });
    };
    renderBtn();
  }

  async function completeGoogleAuth(authPayload) {
    const res = await API.call('auth_google', authPayload);
    const session = {
      id_token: authPayload.id_token || '',
      email: res.user.email,
      name: res.user.name,
      picture: res.user.picture || '',
      roles: res.user.roles || ['anggota'],
      registered: Boolean(res.registered)
    };
    API.setSession(session);
    state.session = session;
    state.activeMode = resolveInitialMode(session);
    state.activePage = session.registered ? defaultPageForMode(state.activeMode) : 'daftar_mandiri';
    closeModal();
    showToast(`Selamat datang, ${session.name}.`);
    await bootstrapAndRender();
  }

  function logout() {
    API.setSession(null);
    state.session = null;
    state.myProfile = null;
    showToast('Anda telah keluar dari portal.');
    bootstrapAndRender();
  }

  // ==================== DATA LOADING ====================
  async function loadDashboardData() {
    if (!state.session) {
      state.publicSummary = await API.call('public_summary');
      return;
    }
    if (!state.session.registered) {
      state.myProfile = null;
      return;
    }

    if (state.activeMode === 'anggota') {
      state.myProfile = await API.call('get_my_profile');
      if (!state.myProfile) {
        state.session.registered = false;
        API.setSession(state.session);
        state.activePage = 'daftar_mandiri';
      }
      return;
    }

    if (state.activePage === 'ringkasan' || state.activePage === 'anggota_crud' || state.activePage === 'kelola_admin') {
      state.adminData = await API.call('admin_list_members', state.adminFilters);
      if (state.activePage === 'ringkasan') {
        state.reports = await API.call('admin_reports');
        state.audits = await API.call('admin_audit_logs');
      }
    } else if (state.activePage === 'laporan') {
      state.reports = await API.call('admin_reports');
    } else if (state.activePage === 'audit') {
      state.audits = await API.call('admin_audit_logs');
    }
  }

  async function bootstrapAndRender() {
    try {
      await loadDashboardData();
    } catch (err) {
      showToast(err.message, 'error');
    }
    render();
    // Inisialisasi dropdown wilayah Indonesia jika ada form alamat yang tampil
    if (document.querySelector('[data-addr-prefix]')) {
      R.initAllBlocks();
    }
  }

  // ==================== PUBLIC LANDING (CLEAN RELEASE) ====================
  function renderPublicLanding() {
    const sum = state.publicSummary || { stats: {}, region_top: [] };
    const s = sum.stats || {};
    const regions = sum.region_top || [];
    const maxReg = regions[0]?.total || 1;

    return `
      <header class="pub-nav">
        <div class="pub-nav-inner">
          <a href="#beranda" class="pub-brand">
            <img src="assets/logo-atmua.jpg" alt="Logo Alumni TMUA UII" class="brand-logo-img">
            <div>
              <div class="pub-brand-title">Alumni TMUA UII</div>
              <div class="pub-brand-sub">Masjid Ulil Albab Universitas Islam Indonesia</div>
            </div>
          </a>
          <nav class="pub-links">
            <a href="#beranda" class="pub-link">Beranda</a>
            <a href="#alur" class="pub-link">Alur Keanggotaan</a>
            <a href="#statistik" class="pub-link">Statistik Alumni</a>
          </nav>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn btn-google btn-sm" onclick="window.TMUA_APP.openLoginModal('login')">
              ${I.googleG('ico-sm')}
              <span>Masuk dengan Google</span>
            </button>
          </div>
        </div>
      </header>

      <div id="beranda" class="bg-grid" style="min-height:calc(100vh - 68px);">
        <div class="pub-container">
          <section class="hero-banner">
            <div class="hero-inner">
              <div style="flex:1;min-width:280px;">
                <div class="hero-eyebrow">
                  ${I.sparkles('ico-sm')}
                  <span>Portal Resmi Ikatan Alumni Takmir Masjid Ulil Albab UII</span>
                </div>
                <h1>Jaringan Keanggotaan &amp; Silaturahmi Alumni TMUA UII</h1>
                <p>
                  Wadah pendataan resmi, verifikasi keanggotaan, penerbitan kartu anggota digital, dan pemetaan potensi alumni Takmir Masjid Ulil Albab Universitas Islam Indonesia lintas generasi.
                </p>
                <div class="hero-actions">
                  <button type="button" class="btn btn-lg" style="background:#ffffff;color:#0f5132;border-color:#ffffff;" onclick="window.TMUA_APP.openLoginModal('register')">
                    ${I.googleG('ico')}
                    <span>Masuk / Daftar dengan Google</span>
                  </button>
                  <a href="#alur" class="btn btn-lg btn-ghost-white">
                    ${I.clipboard('ico')}
                    <span>Lihat Alur Pendaftaran</span>
                  </a>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;align-items:center;gap:10px;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.22);padding:22px 26px;border-radius:20px;backdrop-filter:blur(6px);">
                <img src="assets/logo-atmua.jpg" alt="Logo Resmi Alumni TMUA" class="brand-logo-img lg" style="width:92px;height:92px;">
                <div style="text-align:center;">
                  <div style="font-size:13px;font-weight:800;color:#fde68a;">ATMU / TMUA UII</div>
                  <div style="font-size:11px;color:rgba(255,255,255,0.88);">Yogyakarta · Indonesia</div>
                </div>
              </div>
            </div>
          </section>

          <section id="statistik" class="kpi-grid">
            <div class="kpi-card">
              <div>
                <div class="kpi-label">Alumni Terverifikasi</div>
                <div class="kpi-value green">${s.admin_verified || 0}</div>
                <div class="kpi-hint">Anggota aktif resmi TMUA</div>
              </div>
              <div class="kpi-icon green">${I.userCheck('ico-lg')}</div>
            </div>
            <div class="kpi-card">
              <div>
                <div class="kpi-label">Total Terdaftar</div>
                <div class="kpi-value">${s.total || 0}</div>
                <div class="kpi-hint">Basis data alumni tercatat</div>
              </div>
              <div class="kpi-icon green">${I.users('ico-lg')}</div>
            </div>
            <div class="kpi-card">
              <div>
                <div class="kpi-label">Lintas Angkatan</div>
                <div class="kpi-value amber">${s.generations_count || 0}</div>
                <div class="kpi-hint">Generasi Takmir Ulil Albab</div>
              </div>
              <div class="kpi-icon amber">${I.award('ico-lg')}</div>
            </div>
            <div class="kpi-card">
              <div>
                <div class="kpi-label">Sebaran Wilayah</div>
                <div class="kpi-value teal">${s.provinces_count || 0}</div>
                <div class="kpi-hint">Provinsi &amp; wilayah domisili</div>
              </div>
              <div class="kpi-icon teal">${I.mapPin('ico-lg')}</div>
            </div>
          </section>

          <section id="alur" style="margin-bottom:24px;">
            <div style="margin-bottom:14px;">
              <h2 style="margin:0;font-size:18px;font-weight:800;color:#111827;">Alur Keanggotaan Alumni TMUA</h2>
              <p style="margin:4px 0 0;font-size:13px;color:#6b7280;">Empat langkah mudah untuk terdaftar dan memperoleh Kartu Anggota Digital resmi.</p>
            </div>
            <div class="step-grid">
              <div class="step-card">
                <span class="step-num">01</span>
                <h4>Masuk dengan Google</h4>
                <p>Klik Masuk/Daftar dengan Google. Akun dan hak akses Anda dikenali secara otomatis tanpa kata sandi tambahan.</p>
              </div>
              <div class="step-card">
                <span class="step-num">02</span>
                <h4>Lengkapi Data &amp; Wilayah</h4>
                <p>Isi data diri, angkatan TMUA/UII, Alamat Domisili, dan Alamat KTP (pilihan wilayah hingga tingkat desa atau luar negeri).</p>
              </div>
              <div class="step-card">
                <span class="step-num">03</span>
                <h4>Verifikasi Pengurus</h4>
                <p>Pengurus Alumni TMUA memverifikasi keabsahan data angkatan dan menyetujui keanggotaan Anda secara resmi.</p>
              </div>
              <div class="step-card">
                <span class="step-num">04</span>
                <h4>Kartu Anggota Digital</h4>
                <p>Nomor anggota unik <code>TMUA</code> terbit otomatis dan kartu anggota digital resmi siap dicetak atau disimpan sebagai PDF.</p>
              </div>
            </div>
          </section>

          <section class="grid-2">
            <div class="card">
              <div class="card-head">
                <div>
                  <h3>${I.mapPin('ico')} Sebaran Provinsi Alumni Terverifikasi</h3>
                  <p>Statistik agregat non-privat dari basis data resmi TMUA.</p>
                </div>
              </div>
              <div class="card-pad">
                ${regions.length ? regions.map(r => `
                  <div class="metric-row">
                    <div class="metric-row-head">
                      <strong>${esc(r.label)}</strong>
                      <span>${r.total} alumni</span>
                    </div>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.round(r.total / maxReg * 100)}%"></div></div>
                  </div>
                `).join('') : '<div style="text-align:center;color:#6b7280;padding:18px 0;">Belum ada data alumni terverifikasi.</div>'}
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h3>${I.shield('ico')} Privasi &amp; Tata Kelola Data</h3>
                  <p>Keamanan data anggota Alumni Takmir Masjid Ulil Albab UII.</p>
                </div>
              </div>
              <div class="card-pad" style="display:flex;flex-direction:column;gap:12px;font-size:13px;color:#374151;">
                <p style="margin:0;">Data privat anggota dilindungi dengan pembatasan hak akses berbasis peran. Nomor KTP disembunyikan dan tidak pernah ditampilkan secara terbuka.</p>
                <p style="margin:0;">Anggota hanya dapat melihat dan memperbarui profil pribadinya sendiri, sedangkan verifikasi dikelola resmi oleh Pengurus Alumni TMUA UII.</p>
                <div style="margin-top:4px;">
                  <button type="button" class="btn btn-primary" onclick="window.TMUA_APP.openLoginModal('login')">
                    ${I.login('ico')}
                    <span>Masuk Portal Alumni</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer class="app-footer">
        Ikatan Alumni Takmir Masjid Ulil Albab Universitas Islam Indonesia (TMUA UII) · alumniulilalbabuii.github.io
      </footer>
    `;
  }

  // ==================== SELF REGISTRATION (WITH DOMISILI & KTP ADDRESS PICKER) ====================
  function renderSelfRegistration() {
    const s = state.session;
    return `
      <header class="pub-nav">
        <div class="pub-nav-inner">
          <div class="pub-brand">
            <img src="assets/logo-atmua.jpg" alt="Logo ATMU" class="brand-logo-img">
            <div>
              <div class="pub-brand-title">Pendaftaran Anggota Alumni TMUA UII</div>
              <div class="pub-brand-sub">${esc(s.email)}</div>
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="window.TMUA_APP.logout()">
            ${I.logout('ico-sm')}<span>Keluar</span>
          </button>
        </div>
      </header>

      <div class="bg-grid" style="min-height:calc(100vh - 68px);padding:28px 18px 48px;">
        <section class="card" style="max-width:860px;margin:0 auto;">
          <div class="card-head">
            <div>
              <h3>${I.userPlus('ico')} Formulir Pendaftaran Anggota Baru</h3>
              <p>Akun Google <strong>${esc(s.email)}</strong> terverifikasi. Lengkapi identitas dan alamat domisili serta KTP Anda.</p>
            </div>
            <span class="status-pill email_verified"><span class="status-dot"></span>Email Tervalidasi</span>
          </div>
          <div class="card-pad">
            <form id="selfRegisterForm" class="form-grid" onsubmit="window.TMUA_APP.submitSelfRegister(event)">
              <div class="field-group full"><label class="field-label">Nama Lengkap <span class="req">*</span></label><input type="text" name="full_name" required minlength="3" value="${esc(s.name)}" placeholder="Nama lengkap beserta gelar (opsional)"></div>
              <div class="field-group"><label class="field-label">Email Akun Google</label><input type="email" value="${esc(s.email)}" disabled style="background:#f3f4f6;color:#4b5563;"></div>
              <div class="field-group"><label class="field-label">Nomor HP / WhatsApp <span class="req">*</span></label><input type="tel" name="phone" required minlength="8" placeholder="0812xxxxxxxx"></div>
              <div class="field-group"><label class="field-label">Angkatan TMUA <span class="req">*</span></label><input type="text" name="tmua_generation" required placeholder="Contoh: 2010"></div>
              <div class="field-group"><label class="field-label">Angkatan UII</label><input type="text" name="uii_generation" placeholder="Contoh: 2008"></div>
              <div class="field-group"><label class="field-label">Program Studi UII</label><input type="text" name="study_program" placeholder="Contoh: Teknik Informatika"></div>
              <div class="field-group"><label class="field-label">Pekerjaan Utama</label><input type="text" name="job" placeholder="Contoh: Dosen / Wiraswasta / Engineer"></div>

              ${R.renderAddressBlock('dom', 'Alamat Domisili Saat Ini', { countryType: 'ID' }, { required: true })}
              ${R.renderAddressBlock('ktp', 'Alamat Sesuai KTP', { countryType: 'ID' }, { required: false, showCopyFromDom: true })}

              <div class="field-group full">
                <label class="check-box-row">
                  <input type="checkbox" name="consent" value="yes" required>
                  <span>Saya menyetujui pemrosesan dan penyimpanan data pribadi secara terbatas untuk keperluan keanggotaan Ikatan Alumni Takmir Masjid Ulil Albab UII.</span>
                </label>
              </div>
              <div class="full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
                <button type="button" class="btn btn-secondary" onclick="window.TMUA_APP.logout()">Batal</button>
                <button type="submit" id="btnSelfReg" class="btn btn-primary">
                  ${I.checkCircle('ico')}<span>Kirim Pendaftaran Anggota</span>
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    `;
  }

  // ==================== DASHBOARD SHELL (CLEAN RELEASE) ====================
  function getNavGroups() {
    const mode = state.activeMode;
    const stats = state.adminData?.stats || {};
    if (mode === 'anggota') {
      return [
        {
          label: 'Portal Anggota',
          items: [
            { id: 'status_saya', label: 'Status Keanggotaan', icon: I.home('ico') },
            { id: 'profil_saya', label: 'Profil Pribadi & Berkas', icon: I.edit('ico') },
            { id: 'kartu_saya', label: 'Kartu Anggota Saya', icon: I.card('ico') }
          ]
        }
      ];
    }

    const groups = [
      {
        label: 'Manajemen Keanggotaan',
        items: [
          { id: 'ringkasan', label: 'Ringkasan Dasbor', icon: I.home('ico') },
          { id: 'anggota_crud', label: 'Data Anggota Alumni', icon: I.users('ico'), badge: stats.total ?? '' },
          { id: 'laporan', label: 'Laporan & Analitik', icon: I.chart('ico') }
        ]
      }
    ];

    if (mode === 'super_admin') {
      groups.push({
        label: 'Kendali Super Admin',
        items: [
          { id: 'kelola_admin', label: 'Kelola Pengurus & Admin', icon: I.shield('ico') },
          { id: 'audit', label: 'Jejak Audit Sistem', icon: I.clipboard('ico') }
        ]
      });
    } else {
      groups.push({
        label: 'Sistem',
        items: [
          { id: 'audit', label: 'Jejak Audit Sistem', icon: I.clipboard('ico') }
        ]
      });
    }
    return groups;
  }

  function getPageMeta() {
    const map = {
      status_saya: ['Status Keanggotaan Saya', 'Pantau status verifikasi dan nomor keanggotaan Alumni TMUA UII'],
      profil_saya: ['Profil Pribadi, Alamat & Berkas', 'Lengkapi biodata privat, alamat domisili & KTP, serta pas foto'],
      kartu_saya: ['Kartu Anggota Digital TMUA', 'Pratinjau kartu resmi terverifikasi siap cetak (Print / PDF)'],
      ringkasan: ['Ringkasan Portal Alumni TMUA', 'Ikhtisar statistik keanggotaan, pendaftar terbaru, dan sebaran wilayah'],
      anggota_crud: ['Manajemen Data Anggota Alumni', 'Kelola seluruh anggota TMUA: tambah, cari, ubah, verifikasi, tolak, dan ekspor CSV'],
      laporan: ['Laporan & Analitik Distribusi Alumni', 'Sebaran alumni terverifikasi berdasarkan wilayah, profesi, angkatan, dan pendidikan'],
      kelola_admin: ['Manajemen Peran Pengurus & Admin', 'Tunjuk atau cabut hak akses Admin dari daftar anggota terverifikasi'],
      audit: ['Jejak Audit Sistem', 'Rekaman kronologis seluruh aktivitas pengelolaan data keanggotaan']
    };
    return map[state.activePage] || ['Portal Alumni TMUA UII', ''];
  }

  function renderDashboardShell(bodyHtml) {
    const sess = state.session;
    const roles = sess.roles || ['anggota'];
    const groups = getNavGroups();
    const [pageTitle, pageSubtitle] = getPageMeta();
    const stats = state.adminData?.stats;

    return `
      <div class="app-shell">
        <div id="mobileBackdrop" class="mobile-drawer-backdrop" onclick="window.TMUA_APP.closeMobileSidebar()"></div>

        <aside id="appSidebar" class="sidebar ${state.sidebarCollapsed ? 'collapsed' : ''}">
          <div class="sidebar-head">
            <div class="brand-wrap">
              <img src="assets/logo-atmua.jpg" alt="Logo ATMU" class="brand-logo-img sm">
              <div class="brand-text">
                <div class="brand-title">TMUA UII</div>
                <div class="brand-sub">${esc(ROLE_LABELS[state.activeMode])} • Portal Alumni</div>
              </div>
            </div>
            <button type="button" class="sidebar-toggle" onclick="window.TMUA_APP.toggleSidebar()" title="Kecilkan / Perluas Menu">
              ${state.sidebarCollapsed ? I.chevronRight('ico') : I.chevronLeft('ico')}
            </button>
          </div>

          <div class="sidebar-pill-box">
            <div class="sidebar-pill">
              <span>${state.activeMode === 'anggota' ? 'Status Akun' : 'Anggota Aktif'}</span>
              <strong>${state.activeMode === 'anggota' ? (state.myProfile?.member_number || 'Anggota') : `${stats?.admin_verified ?? 0} Alumni`}</strong>
            </div>
          </div>

          <nav class="sidebar-nav">
            ${groups.map(g => `
              <div>
                <div class="nav-group-label">${esc(g.label)}</div>
                ${g.items.map(it => `
                  <button type="button" class="nav-item ${state.activePage === it.id ? 'active' : ''}" onclick="window.TMUA_APP.selectPage('${it.id}')" title="${esc(it.label)}">
                    <span class="nav-item-left">
                      ${it.icon}
                      <span class="nav-item-label">${esc(it.label)}</span>
                    </span>
                    ${it.badge !== undefined && it.badge !== '' ? `<span class="nav-badge">${it.badge}</span>` : ''}
                  </button>
                `).join('')}
              </div>
            `).join('')}
          </nav>

          <div class="sidebar-foot">
            <div class="sidebar-user-box">
              <div class="sidebar-user-name">${esc(sess.name)}</div>
              <div class="sidebar-user-email">${esc(sess.email)}</div>
            </div>
            <button type="button" class="sidebar-logout-btn" onclick="window.TMUA_APP.logout()">
              ${I.logout('ico')}<span>Keluar</span>
            </button>
          </div>
        </aside>

        <div class="main-area">
          <header class="topbar">
            <div class="topbar-left">
              <button type="button" class="mobile-menu-btn" onclick="window.TMUA_APP.openMobileSidebar()" aria-label="Buka Menu">
                ${I.menu('ico-lg')}
              </button>
              <div style="min-width:0;">
                <h1 class="topbar-title">${esc(pageTitle)}</h1>
                <p class="topbar-sub">${esc(pageSubtitle)}</p>
              </div>
            </div>

            <div class="topbar-actions">
              ${roles.length > 1 ? `
                <div class="role-switcher" title="Ganti Peran Aktif">
                  ${['super_admin', 'admin', 'anggota'].filter(r => roles.includes(r)).map(r => `
                    <button type="button"
                      class="role-switch-btn ${state.activeMode === r ? 'active' : ''} ${r === 'super_admin' ? 'super' : ''}"
                      onclick="window.TMUA_APP.switchMode('${r}')">
                      ${esc(ROLE_LABELS[r])}
                    </button>
                  `).join('')}
                </div>
              ` : roleBadge(state.activeMode)}
            </div>
          </header>

          <main class="workspace bg-grid">${bodyHtml}</main>

          <footer class="app-footer">
            Ikatan Alumni Takmir Masjid Ulil Albab Universitas Islam Indonesia (TMUA UII) · alumniulilalbabuii.github.io
          </footer>
        </div>
      </div>
    `;
  }

  // ==================== MEMBER PAGES ====================
  function renderMemberStatusPage() {
    const m = state.myProfile;
    if (!m) return '<div class="card card-pad">Memuat data keanggotaan...</div>';
    const isVerified = m.status === 'admin_verified';

    return `
      <section class="hero-banner">
        <div class="hero-inner">
          <div>
            <div class="hero-eyebrow">${I.sparkles('ico-sm')}<span>Dasbor Anggota Alumni TMUA UII</span></div>
            <h2>Assalamu'alaikum, ${esc(m.full_name)}</h2>
            <p>
              ${isVerified
                ? `Keanggotaan Anda telah <strong>terverifikasi resmi</strong> dengan Nomor Anggota <strong>${esc(m.member_number)}</strong>.`
                : m.status === 'rejected'
                  ? `Pendaftaran Anda memerlukan perbaikan. Alasan: ${esc(m.rejected_reason || '-')}`
                  : 'Data pendaftaran Anda telah diterima dan sedang menunggu verifikasi dari Pengurus Alumni TMUA.'}
            </p>
            <div class="hero-actions">
              <button type="button" class="btn" style="background:#fff;color:#0f5132;border-color:#fff;" onclick="window.TMUA_APP.selectPage('profil_saya')">
                ${I.edit('ico')}<span>Lengkapi Profil &amp; Alamat</span>
              </button>
              ${isVerified ? `
                <button type="button" class="btn btn-ghost-white" onclick="window.TMUA_APP.selectPage('kartu_saya')">
                  ${I.card('ico')}<span>Lihat &amp; Cetak Kartu</span>
                </button>
              ` : ''}
            </div>
          </div>
          <img src="assets/logo-atmua.jpg" alt="Logo ATMU" class="brand-logo-img lg" style="width:76px;height:76px;">
        </div>
      </section>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div><div class="kpi-label">Status Keanggotaan</div><div style="margin:8px 0 4px;">${statusBadge(m.status)}</div><div class="kpi-hint">Tercatat resmi</div></div>
          <div class="kpi-icon green">${I.shield('ico-lg')}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Nomor Anggota</div><div style="margin:8px 0 4px;">${m.member_number ? `<span class="mono-chip">${esc(m.member_number)}</span>` : '<span style="color:#6b7280;font-weight:700;">Menunggu Verifikasi</span>'}</div><div class="kpi-hint">Identitas resmi TMUA</div></div>
          <div class="kpi-icon teal">${I.card('ico-lg')}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Angkatan TMUA / UII</div><div class="kpi-value" style="font-size:22px;">${esc(m.tmua_generation)} / ${esc(m.uii_generation || '-')}</div><div class="kpi-hint">${esc(m.study_program || 'Program studi belum diisi')}</div></div>
          <div class="kpi-icon amber">${I.graduation('ico-lg')}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Domisili Saat Ini</div><div class="kpi-value" style="font-size:18px;margin-top:10px;">${esc(m.city || '-')}</div><div class="kpi-hint">${esc(m.province || m.domicile_country || '-')}</div></div>
          <div class="kpi-icon green">${I.mapPin('ico-lg')}</div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><h3>${I.user('ico')} Ringkasan Biodata Anda</h3><p>Pastikan alamat domisili, alamat KTP, dan profesi Anda selalu mutakhir.</p></div>
          <button type="button" class="btn btn-soft btn-sm" onclick="window.TMUA_APP.selectPage('profil_saya')">Ubah Profil</button>
        </div>
        <div class="card-pad">
          <div class="detail-grid">
            <div class="detail-item"><label>Email Akun Google</label><div>${esc(m.email)}</div></div>
            <div class="detail-item"><label>No. HP / WhatsApp</label><div>${esc(m.phone || '-')}</div></div>
            <div class="detail-item full"><label>Alamat Domisili Saat Ini</label><div>${esc(R.formatFullAddress(m, 'dom'))}</div></div>
            <div class="detail-item full"><label>Alamat Sesuai KTP</label><div>${esc(R.formatFullAddress(m, 'ktp'))}</div></div>
            <div class="detail-item"><label>Pekerjaan &amp; Instansi</label><div>${esc(m.job || '-')} — ${esc(m.main_institution || '-')}</div></div>
            <div class="detail-item"><label>Pendidikan Terakhir</label><div>${esc(m.latest_education || '-')} (${esc(m.study_program || '-')})</div></div>
            <div class="detail-item"><label>Bidang Keahlian</label><div>${esc(m.expertise || '-')}</div></div>
            <div class="detail-item"><label>Komitmen Infak Alumni</label><div>${esc(m.infak_commitment || '-')} ${m.infak_payment_method ? '(' + esc(m.infak_payment_method) + ')' : ''}</div></div>
          </div>
        </div>
      </section>
    `;
  }

  function renderMemberProfilePage() {
    const m = state.myProfile;
    if (!m) return '';
    return `
      <div class="grid-12">
        <section class="card">
          <div class="card-head">
            <div><h3>${I.edit('ico')} Formulir Profil Pribadi Anggota</h3><p>Nomor KTP disembunyikan demi privasi. Lengkapi alamat hingga level desa (Indonesia) atau wilayah luar negeri.</p></div>
            ${statusBadge(m.status)}
          </div>
          <div class="card-pad">
            <form id="myProfileForm" class="form-grid" onsubmit="window.TMUA_APP.submitMyProfile(event)">
              <div class="form-section-title">${I.user('ico-sm')} Data Pribadi &amp; Keluarga</div>
              <div class="field-group full"><label class="field-label">Nama Lengkap <span class="req">*</span></label><input type="text" name="full_name" required value="${esc(m.full_name)}"></div>
              <div class="field-group"><label class="field-label">No. HP / WhatsApp <span class="req">*</span></label><input type="tel" name="phone" required value="${esc(m.phone)}"></div>
              <div class="field-group"><label class="field-label">Jenis Kelamin</label>
                <select name="gender">
                  <option value="">— Pilih —</option>
                  <option value="Pria" ${m.gender === 'Pria' ? 'selected' : ''}>Pria</option>
                  <option value="Wanita" ${m.gender === 'Wanita' ? 'selected' : ''}>Wanita</option>
                </select>
              </div>
              <div class="field-group"><label class="field-label">Angkatan TMUA <span class="req">*</span></label><input type="text" name="tmua_generation" required value="${esc(m.tmua_generation)}"></div>
              <div class="field-group"><label class="field-label">Angkatan UII</label><input type="text" name="uii_generation" value="${esc(m.uii_generation || '')}"></div>
              <div class="field-group"><label class="field-label">Tanggal Lahir</label><input type="date" name="birth_date" value="${esc(m.birth_date || '')}"></div>
              <div class="field-group"><label class="field-label">Golongan Darah</label>
                <select name="blood_type">
                  <option value="">— Pilih —</option>
                  ${['A', 'B', 'AB', 'O'].map(b => `<option value="${b}" ${m.blood_type === b ? 'selected' : ''}>${b}</option>`).join('')}
                </select>
              </div>
              <div class="field-group"><label class="field-label">Pendonor Darah</label>
                <select name="is_blood_donor">
                  <option value="no" ${!m.is_blood_donor ? 'selected' : ''}>Tidak</option>
                  <option value="yes" ${m.is_blood_donor ? 'selected' : ''}>Ya, Bersedia</option>
                </select>
              </div>
              <div class="field-group"><label class="field-label">Status Pernikahan</label><input type="text" name="marital_status" value="${esc(m.marital_status || '')}"></div>
              <div class="field-group"><label class="field-label">Nama Pasangan</label><input type="text" name="spouse_name" value="${esc(m.spouse_name || '')}"></div>
              <div class="field-group"><label class="field-label">Jumlah Anak</label><input type="number" min="0" name="children_count" value="${m.children_count ?? ''}"></div>

              <div class="form-section-title">${I.mapPin('ico-sm')} Alamat Domisili &amp; Alamat KTP</div>
              ${R.renderAddressBlock('dom', 'Alamat Domisili Saat Ini', {
                countryType: m.domicile_country_type || 'ID',
                country: m.domicile_country || 'Indonesia',
                province: m.province || '',
                city: m.city || '',
                district: m.domicile_district || '',
                village: m.domicile_village || '',
                address: m.domicile_address || '',
                postal: m.domicile_postal_code || ''
              }, { required: true })}
              ${R.renderAddressBlock('ktp', 'Alamat Sesuai KTP', {
                countryType: m.ktp_country_type || 'ID',
                country: m.ktp_country || 'Indonesia',
                province: m.ktp_province || m.province || '',
                city: m.ktp_city || m.city || '',
                district: m.ktp_district || '',
                village: m.ktp_village || '',
                address: m.ktp_address || '',
                postal: m.postal_code || ''
              }, { required: false, showCopyFromDom: true })}

              <div class="form-section-title">${I.graduation('ico-sm')} Pendidikan, Profesi &amp; Infak</div>
              <div class="field-group"><label class="field-label">Program Studi UII</label><input type="text" name="study_program" value="${esc(m.study_program || '')}"></div>
              <div class="field-group"><label class="field-label">Pendidikan Terakhir</label>
                <select name="latest_education">
                  <option value="">— Pilih —</option>
                  ${['D3', 'S1', 'S2', 'S3', 'Profesi'].map(ed => `<option value="${ed}" ${m.latest_education === ed ? 'selected' : ''}>${ed}</option>`).join('')}
                </select>
              </div>
              <div class="field-group"><label class="field-label">Pekerjaan Utama</label><input type="text" name="job" value="${esc(m.job || '')}"></div>
              <div class="field-group"><label class="field-label">Instansi Utama</label><input type="text" name="main_institution" value="${esc(m.main_institution || '')}"></div>
              <div class="field-group"><label class="field-label">Bidang Keahlian</label><input type="text" name="expertise" value="${esc(m.expertise || '')}"></div>
              <div class="field-group"><label class="field-label">Pekerjaan Sampingan</label><input type="text" name="side_job" value="${esc(m.side_job || '')}"></div>
              <div class="field-group"><label class="field-label">Kesanggupan Infak</label><input type="text" name="infak_commitment" value="${esc(m.infak_commitment || '')}" placeholder="Contoh: Rp 100.000 / bulan"></div>
              <div class="field-group"><label class="field-label">Metode Infak</label><input type="text" name="infak_payment_method" value="${esc(m.infak_payment_method || '')}" placeholder="Transfer BSI / QRIS"></div>
              <div class="field-group full"><label class="field-label">Website / LinkedIn</label><input type="text" name="website" value="${esc(m.website || '')}" placeholder="https://..."></div>

              <div class="full" style="display:flex;justify-content:flex-end;margin-top:8px;">
                <button type="submit" id="btnSaveMyProfile" class="btn btn-primary">
                  ${I.checkCircle('ico')}<span>Simpan Perubahan Profil</span>
                </button>
              </div>
            </form>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div><h3>${I.upload('ico')} Pas Foto &amp; Berkas</h3><p>Format JPG atau PNG (maks. 2,5 MB).</p></div>
          </div>
          <div class="card-pad" style="display:flex;flex-direction:column;gap:14px;">
            <div class="upload-card">
              <div class="upload-thumb">
                ${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="Pas Foto">` : I.user('ico-lg')}
              </div>
              <div style="flex:1;min-width:0;">
                <strong style="font-size:13px;display:block;">Pas Foto Resmi</strong>
                <span style="font-size:11.5px;color:#6b7280;display:block;margin:2px 0 8px;">Tampil pada Kartu Anggota Digital Anda.</span>
                <label class="btn btn-soft btn-sm" style="cursor:pointer;">
                  ${I.upload('ico-sm')}<span>Unggah Pas Foto</span>
                  <input type="file" accept="image/png,image/jpeg" style="display:none;" onchange="window.TMUA_APP.uploadMyFile(event, 'photo')">
                </label>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderDigitalCardMarkup(m) {
    const fmtName = R.formatTitleCase(m.full_name, true);
    const fmtCity = R.formatTitleCase(m.city || '', false);
    const fmtProv = R.formatTitleCase(m.province || '', false);
    const fmtCountry = R.formatTitleCase(m.domicile_country || '', false);
    const fmtJob = R.formatTitleCase(m.job || '', false) || '-';
    const fmtStudy = R.formatTitleCase(m.study_program || '', false) || '-';
    const domLabel = (m.domicile_country_type === 'LN' && fmtCountry)
      ? `${fmtCity}${fmtCity ? ', ' : ''}${fmtCountry}`
      : `${fmtCity || '-'}${fmtProv ? ', ' + fmtProv : ''}`;
    return `
      <section class="member-id-card">
        <div class="member-id-head">
          <div style="display:flex;align-items:center;gap:14px;">
            <img src="assets/logo-atmua.jpg" alt="Logo ATMU" class="brand-logo-img" style="width:52px;height:52px;border-color:rgba(253,230,138,0.7);">
            <div>
              <div style="font-size:15px;font-weight:800;letter-spacing:0.02em;">KARTU ANGGOTA ALUMNI TAKMIR MASJID ULIL ALBAB UII</div>
              <div style="font-size:12px;color:rgba(255,255,255,0.88);margin-top:2px;">Ikatan Alumni TMUA • Universitas Islam Indonesia</div>
            </div>
          </div>
          <span style="background:rgba(255,255,255,0.16);border:1px solid rgba(253,230,138,0.55);color:#fde68a;padding:5px 12px;border-radius:999px;font-size:11px;font-weight:800;white-space:nowrap;">AKTIF</span>
        </div>

        <div class="member-id-body">
          <div class="member-photo-frame">
            ${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="Pas Foto ${esc(fmtName)}" referrerpolicy="no-referrer">` : `<span>${esc(initials(fmtName))}</span><span style="font-size:10px;letter-spacing:0.08em;margin-top:6px;opacity:0.75;">PAS FOTO</span>`}
          </div>
          <div class="member-id-info">
            <span class="mono-chip">${esc(m.member_number)}</span>
            <h2>${esc(fmtName)}</h2>
            <div class="member-id-grid">
              <div><label>Angkatan TMUA</label><div>${esc(m.tmua_generation)}</div></div>
              <div><label>Angkatan UII</label><div>${esc(m.uii_generation || '-')}</div></div>
              <div><label>Domisili</label><div>${esc(domLabel)}</div></div>
              <div><label>Pekerjaan</label><div>${esc(fmtJob)}</div></div>
              <div><label>Program Studi</label><div>${esc(fmtStudy)}</div></div>
              <div><label>Status Keanggotaan</label><div>Anggota Terverifikasi</div></div>
            </div>
          </div>
        </div>

        <div class="member-id-foot">
          <span>Kartu Keanggotaan Digital Resmi Alumni TMUA UII</span>
          <span>ID Validasi: <strong>${esc(m.member_number)}</strong></span>
        </div>
      </section>
    `;
  }

  function renderMemberCardPage() {
    const m = state.myProfile;
    if (!m) return '';
    if (m.status !== 'admin_verified') {
      return `
        <section class="card" style="max-width:640px;margin:0 auto;">
          <div class="card-head"><div><h3>${I.alert('ico')} Kartu Anggota Belum Tersedia</h3><p>Kartu digital otomatis aktif setelah pendaftaran disetujui oleh Pengurus.</p></div></div>
          <div class="card-pad">
            <div class="alert warning">${I.clock('ico')}<div>Status keanggotaan Anda saat ini: <strong>${STATUS_META[m.status]?.label || m.status}</strong>.</div></div>
            <button type="button" class="btn btn-primary" onclick="window.TMUA_APP.selectPage('profil_saya')">${I.edit('ico')}<span>Lengkapi Profil &amp; Pas Foto</span></button>
          </div>
        </section>
      `;
    }
    return `
      <div class="no-print" style="max-width:740px;margin:0 auto 16px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <span style="font-size:12.5px;color:#6b7280;">Klik cetak untuk menyimpan sebagai PDF atau mencetak kartu fisik.</span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="window.TMUA_APP.selectPage('profil_saya')">${I.edit('ico-sm')}<span>Ganti Pas Foto</span></button>
          <button type="button" class="btn btn-primary btn-sm" onclick="window.print()">${I.printer('ico-sm')}<span>Cetak / Simpan PDF</span></button>
        </div>
      </div>
      ${renderDigitalCardMarkup(m)}
    `;
  }

  // ==================== ADMIN & SUPER ADMIN PAGES ====================
  function renderAdminSummaryPage() {
    const s = state.adminData.stats || {};
    const members = (state.adminData.members || []).slice(0, 6);
    const regions = (state.reports?.province || []).slice(0, 6);
    const maxReg = regions[0]?.total || 1;
    const audits = (state.audits || []).slice(0, 6);

    return `
      <section class="kpi-grid">
        <div class="kpi-card"><div><div class="kpi-label">Total Anggota</div><div class="kpi-value">${s.total || 0}</div><div class="kpi-hint">${s.generations_count || 0} angkatan TMUA</div></div><div class="kpi-icon green">${I.users('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Terverifikasi</div><div class="kpi-value green">${s.admin_verified || 0}</div><div class="kpi-hint">Nomor anggota aktif</div></div><div class="kpi-icon green">${I.userCheck('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Menunggu Verifikasi</div><div class="kpi-value amber">${(s.email_pending || 0) + (s.email_verified || 0)}</div><div class="kpi-hint">${s.email_verified || 0} siap disetujui</div></div><div class="kpi-icon amber">${I.clock('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Sebaran Wilayah</div><div class="kpi-value teal">${s.provinces_count || 0}</div><div class="kpi-hint">Provinsi / negara domisili</div></div><div class="kpi-icon teal">${I.mapPin('ico-lg')}</div></div>
      </section>

      <div class="grid-12">
        <section class="card">
          <div class="card-head">
            <div><h3>${I.users('ico')} Anggota Terbaru</h3><p>Enam anggota terakhir pada basis data alumni TMUA.</p></div>
            <button type="button" class="btn btn-soft btn-sm" onclick="window.TMUA_APP.selectPage('anggota_crud')">Lihat Semua (${s.total || 0})</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Anggota</th><th>Angkatan</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                ${members.map(m => `
                  <tr>
                    <td>
                      <div class="member-cell">
                        <div class="avatar">${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="" referrerpolicy="no-referrer">` : esc(initials(m.full_name))}</div>
                        <div><div class="member-name">${esc(m.full_name)}</div><div class="member-meta">${esc(m.email)}</div></div>
                      </div>
                    </td>
                    <td><strong>TMUA ${esc(m.tmua_generation)}</strong><div class="member-meta">${esc(m.city)}</div></td>
                    <td>${statusBadge(m.status)}</td>
                    <td>
                      <div class="action-group">
                        <button type="button" class="icon-btn" title="Detail" onclick="window.TMUA_APP.openDetailModal(${m.id})">${I.eye('ico-sm')}</button>
                        <button type="button" class="icon-btn teal" title="Ubah" onclick="window.TMUA_APP.openMemberFormModal(${m.id})">${I.edit('ico-sm')}</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <div>
          <section class="card">
            <div class="card-head"><div><h3>${I.mapPin('ico')} Top Provinsi</h3><p>Anggota terverifikasi.</p></div></div>
            <div class="card-pad">
              ${regions.length ? regions.map(r => `
                <div class="metric-row">
                  <div class="metric-row-head"><strong>${esc(r.label)}</strong><span>${r.total} alumni</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${Math.round(r.total / maxReg * 100)}%"></div></div>
                </div>
              `).join('') : '<div style="text-align:center;color:#6b7280;">Belum ada data.</div>'}
            </div>
          </section>

          <section class="card">
            <div class="card-head"><div><h3>${I.clipboard('ico')} Aktivitas Terakhir</h3></div></div>
            <div class="card-pad" style="padding-top:12px;padding-bottom:12px;">
              ${audits.map(a => `
                <div style="padding:7px 0;border-bottom:1px solid #f3f4f6;">
                  <div style="font-size:12px;font-weight:700;">${esc(a.action)}</div>
                  <div style="font-size:11px;color:#6b7280;">${esc(a.detail)}</div>
                </div>
              `).join('') || '<div style="color:#6b7280;font-size:12px;">Belum ada log.</div>'}
            </div>
          </section>
        </div>
      </div>
    `;
  }

  function renderAdminCrudPage() {
    const d = state.adminData;
    const s = d.stats || {};
    const f = state.adminFilters;
    const isSuper = state.activeMode === 'super_admin';
    const members = d.members || [];

    return `
      <section class="kpi-grid">
        <div class="kpi-card"><div><div class="kpi-label">Total Anggota</div><div class="kpi-value">${s.total || 0}</div><div class="kpi-hint">Seluruh data tercatat</div></div><div class="kpi-icon green">${I.users('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Terverifikasi</div><div class="kpi-value green">${s.admin_verified || 0}</div><div class="kpi-hint">Kartu digital aktif</div></div><div class="kpi-icon green">${I.checkCircle('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Menunggu Verifikasi</div><div class="kpi-value amber">${(s.email_pending || 0) + (s.email_verified || 0)}</div><div class="kpi-hint">Perlu tindak lanjut</div></div><div class="kpi-icon amber">${I.clock('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Ditolak</div><div class="kpi-value rose">${s.rejected || 0}</div><div class="kpi-hint">Perlu peninjauan</div></div><div class="kpi-icon rose">${I.xCircle('ico-lg')}</div></div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h3>${I.users('ico')} Direktori &amp; Manajemen Data Anggota Alumni</h3>
            <p>Menampilkan <strong>${members.length}</strong> dari <strong>${s.total || 0}</strong> anggota tercatat. Nomor KTP disembunyikan sesuai kebijakan privasi.</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.TMUA_APP.exportFilteredCsv()">${I.download('ico-sm')}<span>Ekspor CSV</span></button>
            <button type="button" class="btn btn-primary btn-sm" onclick="window.TMUA_APP.openMemberFormModal(null)">${I.plus('ico-sm')}<span>Tambah Anggota</span></button>
          </div>
        </div>

        <div class="filter-bar">
          <div class="status-tabs">
            ${[
              ['ALL', 'Semua', s.total || 0],
              ['admin_verified', 'Anggota Terverifikasi', s.admin_verified || 0],
              ['email_verified', 'Menunggu Verifikasi Admin', s.email_verified || 0],
              ['email_pending', 'Menunggu Email', s.email_pending || 0],
              ['rejected', 'Ditolak', s.rejected || 0]
            ].map(([val, lbl, cnt]) => `
              <button type="button" class="status-tab ${f.status === val ? 'active' : ''}" onclick="window.TMUA_APP.setFilter('status', '${val}')">
                ${lbl} <span class="tab-count">${cnt}</span>
              </button>
            `).join('')}
          </div>

          <div class="search-controls">
            <div class="search-box">
              <span class="search-ico">${I.search('ico')}</span>
              <input type="search" id="crudSearchInput" value="${esc(f.q)}" placeholder="Cari nama, email, HP, kota, desa, pekerjaan, atau nomor anggota..." oninput="window.TMUA_APP.onSearchInput(this.value)">
            </div>
            <select class="filter-select" onchange="window.TMUA_APP.setFilter('generation', this.value)">
              <option value="ALL">Semua Angkatan TMUA</option>
              ${(d.generations || []).map(g => `<option value="${esc(g)}" ${f.generation === g ? 'selected' : ''}>Angkatan ${esc(g)}</option>`).join('')}
            </select>
            <select class="filter-select" onchange="window.TMUA_APP.setFilter('province', this.value)">
              <option value="ALL">Semua Provinsi</option>
              ${(d.provinces || []).map(p => `<option value="${esc(p)}" ${f.province === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nama &amp; Kontak</th>
                <th>Angkatan</th>
                <th>Domisili</th>
                <th>Status &amp; Profesi</th>
                <th>Nomor Anggota</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${members.length ? members.map(m => {
                const isMainSuper = m.email.toLowerCase() === (CFG.SUPER_ADMIN_EMAIL || '').toLowerCase();
                return `
                  <tr>
                    <td>
                      <div class="member-cell">
                        <div class="avatar">${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="" referrerpolicy="no-referrer">` : esc(initials(m.full_name))}</div>
                        <div>
                          <div class="member-name">${esc(m.full_name)}</div>
                          <div class="member-meta">${esc(m.email)} · ${esc(m.phone)}</div>
                        </div>
                      </div>
                    </td>
                    <td><strong>TMUA ${esc(m.tmua_generation)}</strong><div class="member-meta">UII ${esc(m.uii_generation || '-')}</div></td>
                    <td>
                      <strong>${esc(m.city || '-')}</strong>
                      <div class="member-meta">${esc(m.domicile_country_type === 'LN' ? (m.domicile_country || 'Luar Negeri') : (m.province || '-'))}</div>
                    </td>
                    <td>
                      <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start;">
                        ${statusBadge(m.status)}
                        ${m.job ? `<span class="member-meta">${esc(m.job)}</span>` : ''}
                      </div>
                    </td>
                    <td>${m.member_number ? `<span class="mono-chip">${esc(m.member_number)}</span>` : '<span class="member-meta">Belum terbit</span>'}</td>
                    <td>
                      <div class="action-group">
                        <button type="button" class="icon-btn" title="Lihat Detail" onclick="window.TMUA_APP.openDetailModal(${m.id})">${I.eye('ico-sm')}</button>
                        <button type="button" class="icon-btn teal" title="Ubah Data" onclick="window.TMUA_APP.openMemberFormModal(${m.id})">${I.edit('ico-sm')}</button>
                        ${m.status !== 'admin_verified' ? `<button type="button" class="icon-btn green" title="Setujui & Verifikasi Admin" onclick="window.TMUA_APP.verifyMember(${m.id})">${I.checkCircle('ico-sm')}</button>` : ''}
                        ${m.status === 'admin_verified' ? `<button type="button" class="icon-btn green" title="Lihat & Cetak Kartu" onclick="window.TMUA_APP.openCardModal(${m.id})">${I.card('ico-sm')}</button>` : ''}
                        ${m.status !== 'rejected' && !isMainSuper ? `<button type="button" class="icon-btn rose" title="Tolak Pendaftaran" onclick="window.TMUA_APP.openRejectModal(${m.id}, '${esc(m.full_name)}')">${I.xCircle('ico-sm')}</button>` : ''}
                        ${isSuper && !isMainSuper ? `<button type="button" class="icon-btn rose" title="Hapus Permanen" onclick="window.TMUA_APP.openDeleteModal(${m.id}, '${esc(m.full_name)}', '${esc(m.email)}')">${I.trash('ico-sm')}</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `
                <tr><td colspan="6"><div class="empty-state"><div class="empty-state-icon">${I.users('ico-lg')}</div><div>Tidak ada anggota yang sesuai filter.</div></div></td></tr>
              `}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderSuperAdminRoleManagerPage() {
    const members = (state.adminData.members || []).filter(m => m.status === 'admin_verified');
    return `
      <section class="card">
        <div class="card-head">
          <div>
            <h3>${I.shield('ico')} Pengaturan Hak Akses Pengurus &amp; Admin</h3>
            <p>Khusus Super Admin. Tunjuk alumni terverifikasi menjadi <strong>Admin</strong> agar dapat membantu pengelolaan data anggota.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Nama &amp; Email Alumni</th><th>No. Anggota &amp; Angkatan</th><th>Peran Saat Ini</th><th>Pengaturan Akses Admin</th></tr></thead>
            <tbody>
              ${members.map(m => {
                const roles = m.roles || ['anggota'];
                const isAdm = roles.includes('admin');
                return `
                  <tr>
                    <td>
                      <div class="member-cell">
                        <div class="avatar">${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="" referrerpolicy="no-referrer">` : esc(initials(m.full_name))}</div>
                        <div><div class="member-name">${esc(m.full_name)}</div><div class="member-meta">${esc(m.email)}</div></div>
                      </div>
                    </td>
                    <td><span class="mono-chip">${esc(m.member_number || '-')}</span><div class="member-meta" style="margin-top:4px;">TMUA ${esc(m.tmua_generation)}</div></td>
                    <td><div style="display:flex;gap:5px;flex-wrap:wrap;">${roles.map(roleBadge).join('')}</div></td>
                    <td>
                      ${isAdm ? `
                        <button type="button" class="btn btn-secondary btn-sm" onclick="window.TMUA_APP.toggleAdminRole(${m.id}, false)">${I.xCircle('ico-sm')}<span>Cabut Hak Admin</span></button>
                      ` : `
                        <button type="button" class="btn btn-soft btn-sm" onclick="window.TMUA_APP.toggleAdminRole(${m.id}, true)">${I.plus('ico-sm')}<span>Jadikan Admin</span></button>
                      `}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderReportsPage() {
    const rep = state.reports || {};
    const s = rep.stats || {};
    const totalVer = s.admin_verified || 1;
    const blocks = [
      ['Distribusi Provinsi / Wilayah', I.mapPin('ico'), rep.province || []],
      ['Distribusi Kota / Kabupaten', I.mapPin('ico'), rep.city || []],
      ['Distribusi Profesi / Pekerjaan', I.briefcase('ico'), rep.job || []],
      ['Distribusi Angkatan TMUA', I.award('ico'), rep.generation || []],
      ['Distribusi Pendidikan Terakhir', I.graduation('ico'), rep.education || []]
    ];

    return `
      <section class="kpi-grid">
        <div class="kpi-card"><div><div class="kpi-label">Basis Laporan (Verified)</div><div class="kpi-value green">${s.admin_verified || 0}</div><div class="kpi-hint">Anggota terverifikasi</div></div><div class="kpi-icon green">${I.userCheck('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Provinsi Tercakup</div><div class="kpi-value teal">${(rep.province || []).length}</div><div class="kpi-hint">Wilayah sebaran alumni</div></div><div class="kpi-icon teal">${I.mapPin('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Ragam Profesi</div><div class="kpi-value">${(rep.job || []).length}</div><div class="kpi-hint">Bidang pekerjaan</div></div><div class="kpi-icon green">${I.briefcase('ico-lg')}</div></div>
        <div class="kpi-card"><div><div class="kpi-label">Angkatan TMUA</div><div class="kpi-value amber">${(rep.generation || []).length}</div><div class="kpi-hint">Lintas generasi</div></div><div class="kpi-icon amber">${I.graduation('ico-lg')}</div></div>
      </section>

      <div class="grid-2">
        ${blocks.map(([title, ico, items]) => {
          const max = items[0]?.total || 1;
          return `
            <section class="card">
              <div class="card-head"><div><h3>${ico} ${title}</h3><p>${items.length} kategori tercatat.</p></div></div>
              <div class="card-pad">
                ${items.length ? items.map(it => `
                  <div class="metric-row">
                    <div class="metric-row-head"><strong>${esc(it.label)}</strong><span>${it.total} orang (${Math.round(it.total / totalVer * 1000) / 10}%)</span></div>
                    <div class="bar-track"><div class="bar-fill" style="width:${Math.round(it.total / max * 100)}%"></div></div>
                  </div>
                `).join('') : '<div style="text-align:center;color:#6b7280;padding:16px 0;">Belum ada data terverifikasi.</div>'}
              </div>
            </section>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderAuditPage() {
    const audits = state.audits || [];
    return `
      <section class="card">
        <div class="card-head">
          <div><h3>${I.clipboard('ico')} Jejak Audit Sistem</h3><p>Rekaman 100 aktivitas terakhir pada basis data keanggotaan.</p></div>
          <span class="mono-chip">${audits.length} entri</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Waktu (UTC)</th><th>Aksi</th><th>Aktor</th><th>Keterangan</th></tr></thead>
            <tbody>
              ${audits.length ? audits.map(a => `
                <tr>
                  <td style="font-family:ui-monospace,monospace;font-size:12px;white-space:nowrap;">${esc(a.time)}</td>
                  <td><span class="mono-chip">${esc(a.action)}</span></td>
                  <td style="font-weight:700;">${esc(a.actor)}</td>
                  <td>${esc(a.detail)}</td>
                </tr>
              `).join('') : '<tr><td colspan="4"><div class="empty-state">Belum ada catatan audit.</div></td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  // ==================== ADMIN MODALS (CRUD + 3-TAB ADDRESS PICKER) ====================
  async function openDetailModal(id) {
    try {
      const m = await API.call('admin_get_member', { id });
      document.getElementById('modalRoot').innerHTML = `
        <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
          <div class="modal-dialog">
            <div class="modal-head">
              <h3>${I.eye('ico')} Detail Profil Anggota</h3>
              <button type="button" class="icon-btn" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button>
            </div>
            <div class="modal-body">
              <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid #e5e7eb;">
                <div class="avatar" style="width:58px;height:58px;font-size:18px;">${m.photo_url ? `<img src="${esc(m.photo_url)}" alt="" referrerpolicy="no-referrer">` : esc(initials(m.full_name))}</div>
                <div style="flex:1;min-width:0;">
                  <div style="font-size:17px;font-weight:800;">${esc(m.full_name)}</div>
                  <div style="font-size:12.5px;color:#6b7280;margin-top:2px;">${esc(m.email)} · ${esc(m.phone)}</div>
                  <div style="margin-top:7px;display:flex;gap:7px;flex-wrap:wrap;align-items:center;">
                    ${statusBadge(m.status)}
                    ${m.member_number ? `<span class="mono-chip">${esc(m.member_number)}</span>` : ''}
                  </div>
                </div>
              </div>
              ${m.rejected_reason ? `<div class="alert error"><strong>Alasan Ditolak:</strong> ${esc(m.rejected_reason)}</div>` : ''}
              <div class="detail-grid">
                <div class="detail-item"><label>Angkatan TMUA / UII</label><div>TMUA ${esc(m.tmua_generation)} / UII ${esc(m.uii_generation || '-')}</div></div>
                <div class="detail-item"><label>Jenis Kelamin &amp; Tgl Lahir</label><div>${esc(m.gender || '-')} · ${esc(m.birth_date || '-')}</div></div>
                <div class="detail-item full"><label>Alamat Domisili Saat Ini</label><div>${esc(R.formatFullAddress(m, 'dom'))}</div></div>
                <div class="detail-item full"><label>Alamat Sesuai KTP</label><div>${esc(R.formatFullAddress(m, 'ktp'))}</div></div>
                <div class="detail-item"><label>Golongan Darah / Donor</label><div>${esc(m.blood_type || '-')} · ${m.is_blood_donor ? 'Pendonor' : 'Tidak'}</div></div>
                <div class="detail-item"><label>Status Pernikahan / Anak</label><div>${esc(m.marital_status || '-')} ${m.children_count !== null && m.children_count !== '' ? '· ' + m.children_count + ' anak' : ''}</div></div>
                <div class="detail-item"><label>Program Studi &amp; Pendidikan</label><div>${esc(m.study_program || '-')} (${esc(m.latest_education || '-')})</div></div>
                <div class="detail-item"><label>Pekerjaan &amp; Instansi</label><div>${esc(m.job || '-')} — ${esc(m.main_institution || '-')}</div></div>
                <div class="detail-item"><label>Bidang Keahlian</label><div>${esc(m.expertise || '-')}</div></div>
                <div class="detail-item"><label>Kesanggupan Infak</label><div>${esc(m.infak_commitment || '-')} ${m.infak_payment_method ? '(' + esc(m.infak_payment_method) + ')' : ''}</div></div>
              </div>
            </div>
            <div class="modal-foot">
              ${m.status === 'admin_verified' ? `<button type="button" class="btn btn-soft btn-sm" onclick="window.TMUA_APP.openCardModal(${m.id})">${I.card('ico-sm')}<span>Kartu Anggota</span></button>` : ''}
              <button type="button" class="btn btn-primary btn-sm" onclick="window.TMUA_APP.openMemberFormModal(${m.id})">${I.edit('ico-sm')}<span>Ubah Data</span></button>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function openCardModal(id) {
    try {
      const m = await API.call('admin_get_member', { id });
      document.getElementById('modalRoot').innerHTML = `
        <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
          <div class="modal-dialog" style="max-width:800px;">
            <div class="modal-head no-print">
              <h3>${I.card('ico')} Kartu Anggota Digital — ${esc(m.full_name)}</h3>
              <button type="button" class="icon-btn" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button>
            </div>
            <div class="modal-body">${renderDigitalCardMarkup(m)}</div>
            <div class="modal-foot no-print">
              <button type="button" class="btn btn-secondary" onclick="window.TMUA_APP.closeModal()">Tutup</button>
              <button type="button" class="btn btn-primary" onclick="window.print()">${I.printer('ico')}<span>Cetak / Simpan PDF</span></button>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function openMemberFormModal(id) {
    let m = {};
    state.editingMemberId = id;
    if (id) {
      try { m = await API.call('admin_get_member', { id }); } catch (err) { showToast(err.message, 'error'); return; }
    }
    const isEdit = Boolean(id);

    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
        <div class="modal-dialog" style="max-width:780px;">
          <div class="modal-head">
            <h3>${isEdit ? I.edit('ico') : I.userPlus('ico')} ${isEdit ? 'Ubah Data Anggota' : 'Tambah Anggota Alumni Baru'}</h3>
            <button type="button" class="icon-btn" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button>
          </div>
          <form id="adminMemberForm" onsubmit="window.TMUA_APP.submitAdminMemberForm(event)" style="display:flex;flex-direction:column;min-height:0;flex:1;">
            <div class="modal-body">
              <div class="modal-tabs">
                <button type="button" class="modal-tab active" data-tab="id" onclick="window.TMUA_APP.switchFormTab('id')">1. Identitas &amp; Status</button>
                <button type="button" class="modal-tab" data-tab="addr" onclick="window.TMUA_APP.switchFormTab('addr')">2. Alamat Domisili &amp; KTP</button>
                <button type="button" class="modal-tab" data-tab="prof" onclick="window.TMUA_APP.switchFormTab('prof')">3. Pendidikan, Profesi &amp; Infak</button>
              </div>

              <div id="formTabId" class="form-grid">
                <div class="field-group full"><label class="field-label">Nama Lengkap <span class="req">*</span></label><input type="text" name="full_name" required minlength="3" value="${esc(m.full_name || '')}"></div>
                <div class="field-group"><label class="field-label">Email <span class="req">*</span></label><input type="email" name="email" required value="${esc(m.email || '')}"></div>
                <div class="field-group"><label class="field-label">No. HP / WhatsApp <span class="req">*</span></label><input type="tel" name="phone" required minlength="8" value="${esc(m.phone || '')}"></div>
                <div class="field-group"><label class="field-label">Angkatan TMUA <span class="req">*</span></label><input type="text" name="tmua_generation" required value="${esc(m.tmua_generation || '')}"></div>
                <div class="field-group"><label class="field-label">Angkatan UII</label><input type="text" name="uii_generation" value="${esc(m.uii_generation || '')}"></div>
                <div class="field-group"><label class="field-label">Jenis Kelamin</label>
                  <select name="gender">
                    <option value="">— Pilih —</option>
                    <option value="Pria" ${m.gender === 'Pria' ? 'selected' : ''}>Pria</option>
                    <option value="Wanita" ${m.gender === 'Wanita' ? 'selected' : ''}>Wanita</option>
                  </select>
                </div>
                <div class="field-group"><label class="field-label">Tanggal Lahir</label><input type="date" name="birth_date" value="${esc(m.birth_date || '')}"></div>
                <div class="field-group ${isEdit ? '' : 'full'}"><label class="field-label">Status Keanggotaan</label>
                  <select name="status">
                    <option value="admin_verified" ${(m.status || 'admin_verified') === 'admin_verified' ? 'selected' : ''}>Anggota Terverifikasi (Nomor Anggota Otomatis)</option>
                    <option value="email_verified" ${m.status === 'email_verified' ? 'selected' : ''}>Menunggu Verifikasi Admin</option>
                    <option value="email_pending" ${m.status === 'email_pending' ? 'selected' : ''}>Menunggu Verifikasi Email</option>
                    <option value="rejected" ${m.status === 'rejected' ? 'selected' : ''}>Ditolak</option>
                  </select>
                </div>
                ${isEdit ? `
                  <div class="field-group">
                    <label class="field-label">Nomor Anggota (Opsional / Koreksi)</label>
                    <input type="text" name="member_number" value="${esc(m.member_number || '')}" placeholder="Otomatis: TMUA-XXXX-0001">
                    <span style="font-size:11px;color:#6b7280;">Jika Angkatan TMUA diubah, tahun pada nomor otomatis ikut menyesuaikan.</span>
                  </div>
                ` : ''}
              </div>

              <div id="formTabAddr" class="form-grid" style="display:none;">
                ${R.renderAddressBlock('dom', 'Alamat Domisili Saat Ini', {
                  countryType: m.domicile_country_type || 'ID',
                  country: m.domicile_country || 'Indonesia',
                  province: m.province || '',
                  city: m.city || '',
                  district: m.domicile_district || '',
                  village: m.domicile_village || '',
                  address: m.domicile_address || '',
                  postal: m.domicile_postal_code || ''
                }, { required: true })}
                ${R.renderAddressBlock('ktp', 'Alamat Sesuai KTP', {
                  countryType: m.ktp_country_type || 'ID',
                  country: m.ktp_country || 'Indonesia',
                  province: m.ktp_province || m.province || '',
                  city: m.ktp_city || m.city || '',
                  district: m.ktp_district || '',
                  village: m.ktp_village || '',
                  address: m.ktp_address || '',
                  postal: m.postal_code || ''
                }, { required: false, showCopyFromDom: true })}
              </div>

              <div id="formTabProf" class="form-grid" style="display:none;">
                <div class="field-group"><label class="field-label">Golongan Darah</label>
                  <select name="blood_type">
                    <option value="">— Pilih —</option>
                    ${['A', 'B', 'AB', 'O'].map(b => `<option value="${b}" ${m.blood_type === b ? 'selected' : ''}>${b}</option>`).join('')}
                  </select>
                </div>
                <div class="field-group"><label class="field-label">Pendonor Darah</label>
                  <select name="is_blood_donor">
                    <option value="no" ${!m.is_blood_donor ? 'selected' : ''}>Tidak</option>
                    <option value="yes" ${m.is_blood_donor ? 'selected' : ''}>Ya, Bersedia</option>
                  </select>
                </div>
                <div class="field-group"><label class="field-label">Status Pernikahan</label><input type="text" name="marital_status" value="${esc(m.marital_status || '')}"></div>
                <div class="field-group"><label class="field-label">Jumlah Anak</label><input type="number" min="0" name="children_count" value="${m.children_count ?? ''}"></div>
                <div class="field-group"><label class="field-label">Program Studi UII</label><input type="text" name="study_program" value="${esc(m.study_program || '')}"></div>
                <div class="field-group"><label class="field-label">Pendidikan Terakhir</label>
                  <select name="latest_education">
                    <option value="">— Pilih —</option>
                    ${['D3', 'S1', 'S2', 'S3', 'Profesi'].map(ed => `<option value="${ed}" ${m.latest_education === ed ? 'selected' : ''}>${ed}</option>`).join('')}
                  </select>
                </div>
                <div class="field-group"><label class="field-label">Pekerjaan Utama</label><input type="text" name="job" value="${esc(m.job || '')}"></div>
                <div class="field-group"><label class="field-label">Instansi Utama</label><input type="text" name="main_institution" value="${esc(m.main_institution || '')}"></div>
                <div class="field-group"><label class="field-label">Bidang Keahlian</label><input type="text" name="expertise" value="${esc(m.expertise || '')}"></div>
                <div class="field-group"><label class="field-label">Kesanggupan Infak</label><input type="text" name="infak_commitment" value="${esc(m.infak_commitment || '')}"></div>
                <div class="field-group"><label class="field-label">Metode Infak</label><input type="text" name="infak_payment_method" value="${esc(m.infak_payment_method || '')}"></div>
                <div class="field-group"><label class="field-label">Website / LinkedIn</label><input type="text" name="website" value="${esc(m.website || '')}"></div>
              </div>
            </div>
            <div class="modal-foot">
              <button type="button" class="btn btn-secondary" onclick="window.TMUA_APP.closeModal()">Batal</button>
              <button type="submit" id="btnAdminSave" class="btn btn-primary">${I.checkCircle('ico')}<span>${isEdit ? 'Simpan Perubahan' : 'Simpan Anggota'}</span></button>
            </div>
          </form>
        </div>
      </div>
    `;

    R.initAllBlocks();
  }

  function openRejectModal(id, name) {
    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
        <div class="modal-dialog sm">
          <div class="modal-head"><h3>${I.xCircle('ico')} Tolak Pendaftaran</h3><button type="button" class="icon-btn" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button></div>
          <form onsubmit="window.TMUA_APP.confirmReject(event, ${id})">
            <div class="modal-body">
              <p style="margin:0 0 12px;">Tuliskan alasan penolakan untuk <strong>${esc(name)}</strong>:</p>
              <div class="field-group"><label class="field-label">Alasan Penolakan <span class="req">*</span></label><textarea id="rejectReasonField" required minlength="3"></textarea></div>
            </div>
            <div class="modal-foot">
              <button type="button" class="btn btn-secondary" onclick="window.TMUA_APP.closeModal()">Batal</button>
              <button type="submit" class="btn btn-danger">Tolak Anggota</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function openDeleteModal(id, name, email) {
    document.getElementById('modalRoot').innerHTML = `
      <div class="modal-backdrop open" onclick="if(event.target===this)window.TMUA_APP.closeModal()">
        <div class="modal-dialog sm">
          <div class="modal-head"><h3>${I.trash('ico')} Konfirmasi Hapus Permanen</h3><button type="button" class="icon-btn" onclick="window.TMUA_APP.closeModal()">${I.close('ico')}</button></div>
          <div class="modal-body">
            <div class="alert error">${I.alert('ico')}<div>Penghapusan data anggota bersifat permanen dan dicatat dalam Jejak Audit.</div></div>
            <p style="margin:0;">Hapus data milik <strong>${esc(name)}</strong> (<code>${esc(email)}</code>)?</p>
          </div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="window.TMUA_APP.closeModal()">Batal</button>
            <button type="button" class="btn btn-danger" onclick="window.TMUA_APP.confirmDelete(${id})">Ya, Hapus Permanen</button>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const root = document.getElementById('appRoot');
    if (!root) return;
    if (!state.session) { root.innerHTML = renderPublicLanding(); return; }
    if (!state.session.registered) { root.innerHTML = renderSelfRegistration(); return; }

    let pageHtml = '';
    if (state.activeMode === 'anggota') {
      if (state.activePage === 'profil_saya') pageHtml = renderMemberProfilePage();
      else if (state.activePage === 'kartu_saya') pageHtml = renderMemberCardPage();
      else pageHtml = renderMemberStatusPage();
    } else {
      if (state.activePage === 'ringkasan') pageHtml = renderAdminSummaryPage();
      else if (state.activePage === 'laporan') pageHtml = renderReportsPage();
      else if (state.activePage === 'kelola_admin') pageHtml = renderSuperAdminRoleManagerPage();
      else if (state.activePage === 'audit') pageHtml = renderAuditPage();
      else pageHtml = renderAdminCrudPage();
    }
    root.innerHTML = renderDashboardShell(pageHtml);
  }

  let searchTimer = null;

  function formToObject(form) {
    const fd = new FormData(form);
    const obj = {};
    for (const [k, v] of fd.entries()) {
      obj[k] = typeof v === 'string' ? v.trim() : v;
    }
    if ('is_blood_donor' in obj) obj.is_blood_donor = obj.is_blood_donor === 'yes';
    if ('children_count' in obj) obj.children_count = obj.children_count === '' ? null : Number(obj.children_count);
    if ('consent' in obj) obj.consent = obj.consent === 'yes';
    return obj;
  }

  window.TMUA_APP = {
    openLoginModal,
    closeModal,
    logout,
    openDetailModal,
    openCardModal,
    openMemberFormModal,
    openRejectModal,
    openDeleteModal,

    toggleSidebar() {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      localStorage.setItem('tmua_gh_sidebar', state.sidebarCollapsed ? '1' : '0');
      render();
    },
    openMobileSidebar() {
      document.getElementById('appSidebar')?.classList.add('mobile-open');
      document.getElementById('mobileBackdrop')?.classList.add('open');
    },
    closeMobileSidebar() {
      document.getElementById('appSidebar')?.classList.remove('mobile-open');
      document.getElementById('mobileBackdrop')?.classList.remove('open');
    },
    async selectPage(pageId) {
      state.activePage = pageId;
      this.closeMobileSidebar();
      await bootstrapAndRender();
    },
    async switchMode(mode) {
      state.activeMode = mode;
      state.activePage = defaultPageForMode(mode);
      await bootstrapAndRender();
    },
    setFilter(key, value) {
      state.adminFilters[key] = value;
      bootstrapAndRender();
    },
    onSearchInput(value) {
      state.adminFilters.q = value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        await loadDashboardData();
        render();
        const inp = document.getElementById('crudSearchInput');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }, 240);
    },
    switchFormTab(tab) {
      document.querySelectorAll('.modal-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      document.getElementById('formTabId').style.display = tab === 'id' ? 'grid' : 'none';
      document.getElementById('formTabAddr').style.display = tab === 'addr' ? 'grid' : 'none';
      document.getElementById('formTabProf').style.display = tab === 'prof' ? 'grid' : 'none';
    },
    async submitSelfRegister(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSelfReg');
      btn.disabled = true;
      try {
        const payload = formToObject(e.target);
        const created = await API.call('register_self', payload);
        state.session.registered = true;
        state.session.name = created.full_name;
        API.setSession(state.session);
        state.activePage = defaultPageForMode(state.activeMode);
        showToast('Pendaftaran berhasil dikirim. Menunggu verifikasi Pengurus.');
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    },
    async submitMyProfile(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSaveMyProfile');
      btn.disabled = true;
      try {
        const payload = formToObject(e.target);
        await API.call('update_my_profile', payload);
        showToast('Profil pribadi dan alamat berhasil disimpan.');
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    },
    uploadMyFile(e, kind) {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2.5 * 1024 * 1024) {
        showToast('Ukuran berkas maksimal 2,5 MB.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          await API.call('upload_my_file', {
            kind,
            filename: file.name,
            mime_type: file.type,
            data_url: reader.result
          });
          showToast('Pas Foto berhasil diunggah.');
          await bootstrapAndRender();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      reader.readAsDataURL(file);
    },
    async submitAdminMemberForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btnAdminSave');
      btn.disabled = true;
      try {
        const payload = formToObject(e.target);
        if (state.editingMemberId) {
          await API.call('admin_update_member', { id: state.editingMemberId, ...payload });
          showToast('Data anggota berhasil diperbarui.');
        } else {
          await API.call('admin_create_member', payload);
          showToast('Anggota baru berhasil ditambahkan.');
        }
        closeModal();
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    },
    async verifyMember(id) {
      try {
        const res = await API.call('admin_verify_member', { id });
        showToast(`Anggota terverifikasi! No. Anggota: ${res.member_number}`);
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    async confirmReject(e, id) {
      e.preventDefault();
      const reason = document.getElementById('rejectReasonField').value.trim();
      try {
        await API.call('admin_reject_member', { id, reason });
        closeModal();
        showToast('Pendaftaran anggota ditandai ditolak.');
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    async confirmDelete(id) {
      try {
        await API.call('admin_delete_member', { id });
        closeModal();
        showToast('Data anggota berhasil dihapus.');
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    async toggleAdminRole(id, grant) {
      try {
        await API.call('superadmin_toggle_admin', { id, grant });
        showToast(grant ? 'Hak akses Admin berhasil diberikan.' : 'Hak akses Admin berhasil dicabut.');
        await bootstrapAndRender();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    exportFilteredCsv() {
      API.downloadCsv(state.adminData.members || []);
      showToast('Berkas CSV berhasil diunduh.');
    }
  };

  if (state.session) {
    state.activeMode = resolveInitialMode(state.session);
    state.activePage = state.session.registered ? defaultPageForMode(state.activeMode) : 'daftar_mandiri';
  }
  bootstrapAndRender();
})();
