# Panduan Langkah demi Langkah Deploy ke `alumniulilalbabuii.github.io` & Google Drive

Panduan ini menjelaskan urutan langkah yang perlu Anda lakukan agar portal **Alumni TMUA UII** tayang gratis di **`https://alumniulilalbabuii.github.io`** dengan penyimpanan data di **Google Drive & Google Sheets** akun **`alumniulilalbabuii@gmail.com`**.

> **Catatan Keamanan:** Jangan pernah menuliskan kata sandi akun Gmail di kode maupun di GitHub. Semua integrasi di bawah ini menggunakan **Google OAuth 2.0** dan **Google Apps Script** resmi sehingga aman 100%.

---

## Langkah 1 — Buat Google OAuth 2.0 Client ID (Untuk Tombol "Masuk dengan Google")

1. Buka browser dan login memakai akun **`alumniulilalbabuii@gmail.com`**.
2. Buka **Google Cloud Console**: https://console.cloud.google.com/
3. Buat proyek baru (misalnya: `Portal-Alumni-TMUA-UII`).
4. Masuk ke menu **APIs & Services → OAuth consent screen** (atau **Google Auth Platform → Branding / Audience**):
   - Pilih tipe **External** → klik **Create**.
   - Isi **App name**: `Portal Alumni TMUA UII`.
   - Isi **User support email** & **Developer contact email**: `alumniulilalbabuii@gmail.com`.
   - Simpan hingga selesai, lalu ubah status publikasi ke **In production** (Publish App) agar semua alumni ber-akun Gmail bisa masuk.
5. Masuk ke menu **Credentials → Create Credentials → OAuth client ID**:
   - **Application type**: pilih **Web application**.
   - **Name**: `GitHub Pages TMUA UII`.
   - Pada bagian **Authorized JavaScript origins**, tambahkan 2 alamat berikut:
     - `https://alumniulilalbabuii.github.io`
     - `http://127.0.0.1:8080` *(opsional, untuk uji coba lokal)*
   - Klik **Create**.
6. Salin **Client ID** yang muncul (berakhiran `.apps.googleusercontent.com`).

---

## Langkah 2 — Pasang Backend Google Drive & Google Sheets (`Code.gs`)

1. Masih login dengan akun **`alumniulilalbabuii@gmail.com`**, buka: https://script.google.com/
2. Klik **New project** → beri nama proyek: `Backend_Portal_TMUA_UII`.
3. Hapus isi bawaan di file `Code.gs`, lalu salin & tempel seluruh isi file **`google-apps-script/Code.gs`** dari folder proyek ini.
4. Pada baris atas `Code.gs`, ganti `ISI_GOOGLE_CLIENT_ID_ANDA_DI_SINI.apps.googleusercontent.com` dengan **Client ID** dari Langkah 1, lalu tekan **Save (Ctrl+S / Cmd+S)**.
5. Jalankan inisialisasi otomatis **satu kali saja**:
   - Pada toolbar atas, pilih fungsi **`setupDatabase`**, lalu klik **Run**.
   - Saat muncul jendela *Authorization required*, klik **Review permissions** → pilih `alumniulilalbabuii@gmail.com` → klik **Advanced → Go to Backend_Portal_TMUA_UII (unsafe) → Allow**.
   - Skrip otomatis membuat folder **`TMUA_Membership`** (berisi sub-folder `Pas_Foto`, `KTP_Privat`, dan Google Sheets **`DB_Alumni_TMUA_UII`**) di Google Drive Anda, serta mendaftarkan `alumniulilalbabuii@gmail.com` sebagai **Super Admin + Admin**!
   - **Impor 56 Data Anggota Real TMUA ke Google Sheets:** Buka file Google Sheets `DB_Alumni_TMUA_UII` yang baru terbentuk di Google Drive → pilih tab **`members`** → klik menu **File → Import → Upload** → pilih file lokal `google-apps-script/Import_56_Anggota_Real_TMUA.csv` → pilih **Replace current sheet** → **Import data** (seluruh 56 alumni real langsung masuk ke Google Sheets dengan Nomor KTP tetap tersembunyi).
6. Publikasikan sebagai Web App:
   - Klik tombol biru **Deploy → New deployment**.
   - Klik ikon gerigi (*Select type*) → pilih **Web app**.
   - **Description**: `v1 Portal Alumni TMUA UII`.
   - **Execute as**: **Me (`alumniulilalbabuii@gmail.com`)**.
   - **Who has access**: **Anyone**.
   - Klik **Deploy** → salin **Web app URL** yang muncul (berakhiran `/exec`).

---

## Langkah 3 — Hubungkan Antarmuka dengan Google (`assets/config.js`)

1. Buka file **`assets/config.js`** di folder proyek ini.
2. Tempelkan 2 nilai yang sudah Anda salin:
   ```js
   GOOGLE_CLIENT_ID: '1234567890-xxxxxxxx.apps.googleusercontent.com',
   APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbxxxxxxxx/exec',
   ```
3. Simpan file tersebut.

---

## Langkah 4 — Upload ke GitHub (`alumniulilalbabuii.github.io`)

1. Login ke https://github.com/ (buat/gunakan akun GitHub dengan username **`alumniulilalbabuii`** agar alamat web menjadi tepat `https://alumniulilalbabuii.github.io`).
2. Buat repositori publik baru bernama persis: **`alumniulilalbabuii.github.io`**.
3. Unggah seluruh isi folder proyek ini (`index.html`, `.nojekyll`, folder `assets/`, dan dokumentasi; *tidak perlu mengunggah data rahasia apa pun*) lewat **GitHub Web Upload** atau perintah Git:
   ```bash
   cd /Users/ovide/Documents/alumniulilalbabuii.github.io
   git init
   git branch -M main
   git add .
   git commit -m "Rilis awal Portal Keanggotaan Alumni TMUA UII"
   git remote add origin https://github.com/alumniulilalbabuii/alumniulilalbabuii.github.io.git
   git push -u origin main
   ```
4. Di repositori GitHub, buka **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → klik **Save**.
5. Tunggu 1–2 menit, lalu buka **`https://alumniulilalbabuii.github.io`** di browser!

---

## Cara Uji Coba di Komputer Lokal Sekarang (Sebelum Deploy)

Anda sudah dapat menguji seluruh tampilan, logo resmi, 3 peran (`Super Admin`, `Admin`, `Anggota`), CRUD, laporan, dan kartu digital secara langsung di komputer lokal melalui:
```text
http://127.0.0.1:8080
```
Klik **Masuk dengan Google** lalu pilih salah satu akun simulasi lokal (`alumniulilalbabuii@gmail.com` untuk Super Admin, `ahmad.fikri@example.com` untuk Admin, atau `budi.rahman@example.com` untuk Anggota).
