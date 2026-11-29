# 📋 Panduan Instalasi — Buku Catatan Dalil (GAS + GitHub Pages + HP)

Ada 3 bagian: **A. Backend (Apps Script)** → **B. Frontend (GitHub Pages)** → **C. Pasang di HP**.
Kerjakan berurutan. Di setiap langkah, kalau ada yang aneh, kirim screenshot-nya.

---
## A. BACKEND — Google Apps Script

> Sudah punya versi lama (HtmlService)? Pakai proyek yang sama. Data Anda **tidak hilang**: setup bersifat aman diulang.

1. Buka https://script.google.com → proyek lama Anda (atau **Proyek baru**).
2. Hapus berkas `Index`, `Stylesheet`, `JavaScript` (tidak dipakai lagi). Isi `Kode.gs` ganti seluruhnya dengan **Kode.gs** terbaru.
3. Pilih fungsi **setupAppEnvironment** → ▶ **Run** → setujui izin.
4. Buka **Execution log** dan **catat KATA SANDI PEMILIK** (14 karakter) — hanya tampil sekali.
   - Lupa? Jalankan fungsi **resetSandiPemilik**.
5. **Deploy → New deployment → Web app** (atau Manage deployments → ✏️ → *New version*):
   - Execute as: **Me**
   - Who has access: **Anyone** (wajib, agar bisa dipanggil dari GitHub; keamanan dijaga kata sandi)
6. Salin **URL Web app** (berakhiran `/exec`). Simpan di Catatan HP.
7. Tes: tempel URL itu di browser → harus tampil `{"success":true,...,"status":"online"}`.

---
## B. FRONTEND — GitHub Pages

**Folder kerja Anda adalah folder `buku-catatan-dalil`** (hasil ekstrak ZIP). Di dalamnya langsung ada
`index.html`, `css/`, `js/`. Di folder inilah `git init` dijalankan — jangan naik atau turun satu level.

### B1. Pasang Git
- **Windows:** unduh dari https://git-scm.com/download/win → Next sampai selesai. Buka **PowerShell**.
- **Mac:** buka Terminal, ketik `git --version` (ikuti tawaran pemasangan).
- Cek: `git --version`

### B2. Akun & identitas
1. Daftar di https://github.com (username Anda jadi bagian alamat situs).
2. Jalankan (ganti dengan data Anda):
```
git config --global user.name "Nama Anda"
git config --global user.email "email-akun-github@contoh.com"
```

### B3. Buat repository
github.com → **+** → **New repository** → nama: `buku-catatan-dalil` → **Public** → **JANGAN** centang README/.gitignore/license → **Create repository**.

### B4. (Opsional) isi URL backend
Buka `js/config.js` dengan Notepad, ganti `GANTI_DENGAN_ID_DEPLOYMENT` hingga URL `/exec` Anda utuh. Boleh dilewati — URL bisa diisi di layar login aplikasi.

### B5. Masuk ke folder & cek isinya (PENTING)
Windows: buka folder `buku-catatan-dalil` di File Explorer → klik address bar → ketik `powershell` → Enter.
```
dir
```
Harus terlihat **`index.html`**, `css`, `js`, `icons`, `sw.js`. Kalau yang terlihat justru folder lain, Anda satu level terlalu tinggi: `cd buku-catatan-dalil` dulu.

### B6. Push pertama (satu per satu)
```
git init
git add .
git commit -m "Upload pertama"
git branch -M main
git remote add origin https://github.com/USERNAME/buku-catatan-dalil.git
git push -u origin main
```
Ganti `USERNAME`. Saat diminta *Password*, tempel **Personal Access Token** (layar tampak kosong saat mengetik — normal).

**Membuat token:** https://github.com/settings/tokens → *Generate new token (classic)* → centang **repo** → Generate → salin `ghp_…` (hanya tampil sekali).

### B7. Aktifkan Pages
Repo → **Settings** → **Pages** → Source: *Deploy from a branch* → Branch **main** / **(root)** → **Save**. Tunggu 1–2 menit.
Alamat situs: `https://USERNAME.github.io/buku-catatan-dalil/`

---
## C. PASANG DI HP

1. Buka alamat situs di HP (**Chrome** untuk Android, **Safari** untuk iPhone).
2. Layar login → buka **Pengaturan server** → tempel URL `/exec` (jika belum di `config.js`) → masukkan **kata sandi** → **Masuk**.
3. Pasang:
   - **Android (Chrome):** menu ⋮ → **Instal aplikasi** (atau *Tambahkan ke layar utama*). Atau **Pengaturan → Pasang di HP → Pasang Aplikasi**.
   - **iPhone (Safari):** tombol **Bagikan** → **Tambah ke Layar Utama**.
4. Buka dari ikon di layar utama. Aplikasi tampil layar penuh dan tetap bisa dibaca tanpa internet.
5. Ganti kata sandi awal: **Pengaturan → Keamanan**.

---
## D. UPDATE di kemudian hari
**Frontend** (dari folder yang sama):
```
git add .
git commit -m "Update"
git push
```
Tunggu 1–2 menit; tutup lalu buka lagi aplikasinya (atau *Ctrl+Shift+R* di komputer).
**Backend:** ubah `Kode.gs` → *Deploy → Manage deployments → ✏️ → New version → Deploy* (URL tetap sama).

---
## E. Masalah umum
| Gejala | Solusi |
|---|---|
| Login: "Server tidak mengembalikan JSON" | Deploy harus **Anyone** & URL berakhiran **/exec**. Deploy ulang *New version*. |
| Login: "Kata sandi salah" terus / terkunci | Terkunci 15 menit setelah 5× salah. Lupa sandi → jalankan `resetSandiPemilik` di editor. |
| Situs GitHub 404 | `index.html` tidak di root repo (git init di folder yang salah). Cek isi repo di github.com. |
| Tampil tanpa gaya/ikon | Perlu internet untuk pertama kali (font & ikon CDN); setelah itu tersimpan. Hard refresh. |
| "Password authentication is not supported" | Gunakan **Personal Access Token**, bukan password akun. |
| Perubahan tidak muncul di HP | Tutup aplikasi sepenuhnya, buka lagi. Cek git push sukses & tunggu 1–2 menit. |
| Ingin keluar dari semua HP | Pengaturan → Keamanan → *Keluar dari semua perangkat*. |
