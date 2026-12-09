# Essenza MCP dengan Supabase

## Jalankan setelah fetch

Checkout `Essenza-MCP`, jalankan `npm ci` dengan Node 22.13 atau versi yang memenuhi `engines.node` di `package.json`, lalu rebuild Android atau iOS. Debug build langsung memakai project Supabase development bersama. Konfigurasinya berisi Project URL dan **publishable key**, dengan akses data dibatasi oleh RLS. Migrasi `20261124123447` sudah diterapkan di project tersebut.

Setiap anggota tim masuk memakai akun sendiri. Google Provider perlu diaktifkan satu kali oleh pemilik project. Setelah itu, anggota tim dapat login Google tanpa menyalin Client Secret atau mengubah konfigurasi lokal.

File migrasi dan tes database berada di backend/supabase. Saat menjalankan Supabase CLI dari root proyek, tambahkan opsi --workdir backend agar CLI menemukan folder Supabase yang baru.

## Pakai project sendiri atau siapkan release

1. Buat project development di organisasi Supabase tim. Gunakan project terpisah dari database produksi.
2. Terapkan [migrasi akun](../backend/supabase/migrations/20261124123447_essenza_account_state.sql) dan [migrasi profil](../backend/supabase/migrations/20261126000000_essenza_profiles.sql) sesuai urutan melalui Supabase CLI atau SQL Editor. Gunakan file yang sama saat menyiapkan database pengembangan baru.
3. Pastikan **Data API** mengekspos schema `public`. Untuk Auth, aktifkan **Email** dan pertahankan **Confirm email**. Biarkan anonymous sign-in nonaktif.
4. Buka **Connect** dan salin **Project URL** serta **Publishable key** (`sb_publishable_...`). Dari root repo, siapkan file konfigurasi lokal.

   ```powershell
   Copy-Item -LiteralPath .env.example -Destination .env
   ```

   Isi `ESSENZA_SUPABASE_URL` dan `ESSENZA_SUPABASE_PUBLISHABLE_KEY` di `.env`. Kedua nilai ini masuk ke bundle mobile. Database password, access token akun Supabase, dan secret/service-role key harus tetap di sisi server. File `.env` sudah diabaikan Git.

5. Hentikan dan jalankan ulang Metro setiap kali mengubah `.env`. Jalankan CocoaPods di macOS sebelum rebuild iOS.

SMTP bawaan Supabase membatasi penerima ke alamat anggota tim. Gunakan alamat anggota tim untuk menguji email konfirmasi. Untuk uji login dan isolasi data, admin development juga bisa membuat dua akun uji terkonfirmasi dari **Authentication → Users**. Sebelum registrasi publik, siapkan [SMTP khusus](https://supabase.com/docs/guides/auth/auth-smtp) dan Site URL HTTPS yang sesuai untuk konfirmasi.

## Aktifkan Google satu kali per project

1. Di **Google Auth Platform → Clients**, buat kredensial OAuth tipe **Web application** pada project milik tim. Pakai callback Supabase project tersebut sebagai **Authorized redirect URI**. Untuk development bersama, nilainya `https://axoltjflgfycfathqued.supabase.co/auth/v1/callback`. Di **Data Access**, pastikan scope identitas `openid`, email, dan profil tersedia.
2. Di **Supabase → Auth → Sign In / Providers → Google**, aktifkan provider dan isi **Client ID** serta **Client Secret** dari Google. Simpan secret di Supabase.
3. Di **Supabase → Auth → URL Configuration → Redirect URLs**, tambahkan persis `com.essenza.app://auth/callback`. App memakai browser sistem, meminta akses dasar identitas, dan menukar kode lewat PKCE S256.
4. Pastikan pengaturan **Audience** di Google mengizinkan akun anggota tim. Uji dengan memilih akun di Google, kembali ke aplikasi, lalu simpan dan buka ulang satu item koleksi. Untuk menguji penautan identitas, gunakan alamat Google yang sama dengan akun email Essenza yang sudah terverifikasi dan periksa koleksi yang sudah ada.

[Panduan Google Provider Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Pengaturan Google OAuth Audience](https://support.google.com/cloud/answer/15549945)

## Android via USB

Pakai port Metro yang kosong. Contoh berikut memakai 8083 dan mengikat Metro ke loopback. Jalankan dari root repo.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'C:\Users\ACER\AppData\Local\Android\Sdk'
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
Get-NetTCPConnection -State Listen -LocalPort 8081,8082,8083 -ErrorAction SilentlyContinue
adb devices -l
adb reverse tcp:8083 tcp:8083
npm.cmd start -- --port 8083
```

Di terminal kedua, ulangi tiga baris pengaturan environment lalu jalankan build.

```powershell
npm.cmd run android -- --port 8083 --no-packager --active-arch-only
```

Untuk mode demo lokal, set `ESSENZA_LOCAL_DEMO=true` di `.env` pada debug build. Kredensial demo ada di [AUTH_DEVELOPMENT.md](AUTH_DEVELOPMENT.md).

## APK Android untuk pengujian pribadi

Jalankan `assembleRelease` dari folder `android` tanpa mengatur variabel `ESSENZA_ANDROID_*` untuk penandatanganan. Gradle memakai keystore debug proyek dan mengisi sidik jari sertifikatnya secara otomatis. APK menyertakan bundel aplikasi dan model ML lokal jika model sudah tersedia di checkout.

```powershell
Set-Location android
.\gradlew.bat :app:assembleRelease
```

Ambil APK dari `android/app/build/outputs/apk/release/app-release.apk`. APK ini ditujukan untuk pengujian pribadi di HP. Untuk menguji login tanpa koneksi backend, set `ESSENZA_LOCAL_DEMO=true` saat build dan gunakan kredensial demo dari [AUTH_DEVELOPMENT.md](AUTH_DEVELOPMENT.md).

## Rilis resmi Android

Isi Project URL HTTPS dan publishable key project rilis. Set `ESSENZA_ANDROID_TRUSTED_CERT_SHA256` di environment build dengan sidik jari SHA-256 sertifikat yang menandatangani APK terpasang. Untuk Play App Signing, pakai sertifikat **app signing** dari Play Console. Pisahkan beberapa sidik jari dengan koma saat rotasi. Upload key dapat berbeda dari sertifikat app signing.

Untuk menandatangani saat build privat, isi `ESSENZA_ANDROID_KEYSTORE`, `ESSENZA_ANDROID_STORE_PASSWORD`, `ESSENZA_ANDROID_KEY_ALIAS`, dan `ESSENZA_ANDROID_KEY_PASSWORD` dari penyimpanan secret tim. Simpan keystore di luar repo. Build tanpa keempat variabel signing menghasilkan artefak unsigned untuk proses penandatanganan eksternal. Sidik jari signer yang valid tetap dibutuhkan.

```powershell
Set-Location android
.\gradlew.bat :app:assembleRelease
```

Rilis memakai Hermes, R8, resource shrinking, dan obfuscation modul aplikasi. Aplikasi memeriksa sertifikat saat startup. Indikasi root menampilkan peringatan. Kontrol akses data tetap dijalankan di Supabase melalui Auth dan RLS.

## Kontrak API dan penyimpanan

| Kebutuhan | Supabase |
| --- | --- |
| Daftar, login, refresh sesi, dan logout | Auth email/password dan Google melalui `@supabase/supabase-js`. Access token berada di memori. Refresh token dan verifier Google disimpan di Android Keystore atau Apple Keychain. |
| Baca koleksi akun | `GET /rest/v1/essenza_account_state` memilih `state,revision`. RLS mengizinkan pembacaan baris milik akun login. |
| Simpan perubahan | `POST /rest/v1/rpc/save_essenza_account_state` menerima `p_state`, `p_expected_revision`, dan `p_expected_user_id`. ID baris selalu diturunkan dari JWT. Parameter ID tambahan memastikan perubahan tertunda dari sesi lama tidak diterapkan ke akun baru. |

Satu snapshot JSONB privat per akun menyimpan profil, preferensi, My Shelf, favorit, journal, scentlists, dan resep Studio. Satu revisi melindungi perubahan snapshot dari penimpaan diam-diam. Jika perangkat lain lebih dulu menyimpan, aplikasi memuat revisi terbaru dan meminta pengguna mengulangi perubahan. Pembacaan awal dan penulisan membutuhkan koneksi.

Klien HTTP terpusat memasang deadline 10 detik. Request baca yang gagal karena jaringan atau server dapat dicoba ulang dengan jeda 1, 2, dan 4 detik selama masih dalam deadline. Data API dapat mengulang satu kali setelah respons `401` jika refresh menghasilkan token untuk akun yang sama. Request penulisan yang mengalami gangguan jaringan meminta pengguna mencoba lagi karena server mungkin sudah menyimpan perubahan. Pemuatan akun dibatalkan saat layar ditutup.

Snapshot demo terenkripsi dengan AES-GCM dan kunci yang disimpan di Keychain/Keystore. App memigrasikan data demo lama saat pertama dibaca.

### Aktifkan pembacaan kondisional snapshot

Deploy [Edge Function `essenza-account`](../backend/supabase/functions/essenza-account/index.ts) ke project target dari root repo menggunakan sesi Supabase CLI milik tim.

```powershell
supabase functions deploy essenza-account --workdir backend --project-ref PROJECT_REF
```

Set `ESSENZA_SNAPSHOT_HTTP=true` di environment build atau `.env` setelah fungsi tersedia. Pada akses berikutnya selama sesi aplikasi, klien mengirim `If-None-Match`. Saat revisi sama, fungsi membaca metadata revisi dan mengembalikan `304` tanpa snapshot. Fungsi memverifikasi pengguna, memakai token pengguna untuk query RLS, dan memakai gzip untuk JSON dengan ukuran mulai 512 karakter ketika klien menerima gzip. Cache snapshot hanya hidup di memori dan dibatasi oleh sesi akun. Perubahan snapshot tetap disimpan melalui RPC dengan pemeriksaan revisi.

Katalog dan inferensi Studio tetap lokal. Scentlist cloud baru bersifat privat secara default. Pengguna dapat memilih foto cover dari galeri. Cover cloud berukuran maksimal 256 piksel per sisi dan disimpan bersama Scentlist di snapshot akun. Interaksi dengan kurator demo tetap simulasi, dan data demo perangkat lama tetap terpisah dari akun cloud. Alur reset kata sandi belum terhubung.

## Verifikasi

- Jalankan `npm run test:ci`. Tes repository mencakup antrean, konflik revisi, penanganan kegagalan, dan identitas akun.
- Jalankan [tes SQL](../backend/supabase/tests/essenza_account_state.sql) pada database development setelah migrasi. Skrip memakai dua akun fixture dalam transaksi yang diakhiri `ROLLBACK`.
- Di Android, masuk sebagai akun uji A, selesaikan onboarding, tambahkan parfum dan catatan pemakaian, tutup lalu buka aplikasi. Logout dan masuk sebagai akun B. Pastikan daftar awal kosong. Masuk kembali sebagai A dan periksa data awalnya.
- Untuk menguji konflik, buka akun A di dua perangkat, simpan dari perangkat pertama lalu ubah koleksi dari perangkat kedua. Perangkat kedua perlu memuat ulang data terbaru sebelum perubahan tersebut dicoba lagi.

Untuk pencarian username, terapkan juga [migrasi pencarian pengguna](../backend/supabase/migrations/20261130000000_search_essenza_users.sql). Pengguna yang sudah login dapat memanggil `supabase.rpc('search_essenza_users', { p_query: 'nama' })`; hasilnya berisi `user_id` dan `username`, maksimal 50 akun. Pencarian tidak membedakan huruf besar/kecil, dan nama mengikuti profil terakhir yang disimpan. Jalankan [pengujian SQL](../backend/supabase/tests/search_essenza_users.sql) pada database pengembangan setelah migrasi.

Untuk memuat Scentlist publik pengguna lain di Home dan Search, terapkan [migrasi feed Scentlist publik](../backend/supabase/migrations/20261208000001_public_scentlists.sql). Feed memakai snapshot akun yang sudah ada dan hanya dapat dibaca oleh pengguna yang sudah masuk.

Untuk menampilkan foto profil dalam hasil pencarian, terapkan juga [migrasi foto pencarian](../backend/supabase/migrations/20261130000001_search_user_photos.sql). Fungsi pencarian mengembalikan foto yang dipilih di aplikasi dari snapshot akun, tanpa mengembalikan isi snapshot lainnya. Jika akun belum menyimpan foto, aplikasi menampilkan avatar bawaan.

## Follow, Share Profile, dan konfirmasi email

- Terapkan migrasi `20261208000000_profile_connections.sql` ke project Supabase yang dipakai APK agar akun dapat saling follow. Jalankan skrip uji `backend/supabase/tests/profile_connections.sql` di database development yang sudah dimigrasi.

## Like, komentar, dan notifikasi Scentlist

Terapkan [migrasi sosial Scentlist](../backend/supabase/migrations/20261209000000_scentlist_social.sql) setelah migrasi follow dan feed Scentlist publik. Migrasi ini:

- menambah kolom `created_at` pada `essenza_follows` (follow lama mendapat waktu saat migrasi dijalankan);
- membuat tabel `essenza_scentlist_likes` dan `essenza_scentlist_comments`. Scentlist dialamatkan dengan `owner_id` + `list_id` karena isinya tetap berada di snapshot akun pemilik. Kedua tabel tidak dapat dibaca langsung oleh klien; akses hanya lewat fungsi berikut;
- `get_essenza_scentlist_social`, `set_essenza_scentlist_like`, `add_essenza_scentlist_comment`, `delete_essenza_scentlist_comment`: like dan komentar hanya bisa diberikan pada Scentlist publik milik orang lain (bukan milik sendiri). Pemilik dapat membaca dan menghapus komentar di Scentlist-nya, penulis dapat menghapus komentarnya sendiri. Komentar 1–280 karakter, maksimal 10 per menit per akun;
- `list_essenza_notifications`: follow, like, dan komentar terbaru untuk akun yang sedang masuk, 30 per halaman.

Lalu terapkan [migrasi badge notifikasi](../backend/supabase/migrations/20261209000001_notification_badge.sql). Migrasi ini membuat tabel `essenza_notification_reads` (waktu terakhir tiap akun membuka Notifications, disimpan di server agar sama di semua perangkat), `count_essenza_unread_notifications` untuk angka di ikon lonceng, dan `mark_essenza_notifications_seen` yang dipanggil saat layar Notifications dibuka. Akun yang sudah ada dianggap sudah membaca semua notifikasi saat migrasi dijalankan.

Jalankan [skrip uji](../backend/supabase/tests/scentlist_social.sql) di database development yang sudah dimigrasi.
- Di **Authentication → URL Configuration → Redirect URLs**, tambahkan `com.essenza.app://auth/email-confirmed`. Gunakan `{{ .ConfirmationURL }}` pada template Confirm signup. Kirim ulang konfirmasi untuk menguji perubahan karena email lama tetap menyimpan URL lama.
- Build ulang APK setelah perubahan manifest. Tes tautan `com.essenza.app://profile/<uuid>` pada perangkat yang sudah memasang APK dengan membuka Essenza dari tautan saat ditutup dan saat terbuka. Aplikasi chat yang tidak mengenali skema khusus mungkin menampilkan tautannya sebagai teks. Tautan HTTPS yang dapat dibuka langsung dari aplikasi chat memerlukan domain serta konfigurasi App Links atau Universal Links.
