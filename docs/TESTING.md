# Pengujian Essenza

## Unit dan komponen

Dari root repo, gunakan Node.js 22 dan jalankan perintah berikut.

```powershell
npm ci
node node_modules/jest/bin/jest.js --runInBand --coverage --watchAll=false
```

GitHub Actions menjalankan Jest dengan coverage pada setiap push dan pull request. Gate Jest mengukur JavaScript di `src`, `backend/client`, dan `backend/supabase/functions`. Ambang berdasarkan baseline proyek adalah 55% untuk lines dan statements, 50% untuk branches, dan 40% untuk functions. Buka `coverage/lcov-report/index.html` untuk melihat cakupan tiap file.

Jest menggunakan preset React Native sesuai setup bare React Native. Tes unit mencakup logika domain, penyimpanan, dan lifecycle hook. Tes komponen memakai React Native Testing Library bersama Navigation, Safe Area, dan AppProvider. Uji akun menyimulasikan respons Supabase untuk kredensial salah, pemuatan akun yang gagal, dan penyimpanan yang dapat dicoba ulang.

## E2E Android dengan Maestro

Pakai emulator QA yang boleh di-reset. Setiap flow menghapus data aplikasi sebelum memulai. Kedua skenario menggunakan akun demo bawaan untuk menguji kredensial salah, pemulihan sesi, dan persistensi scentlist di perangkat. Gunakan checkout ini untuk menjalankan Metro dan build native supaya bundle dan APK memakai revisi yang sama.

1. Siapkan Android SDK, JDK Android Studio, dan [Maestro CLI](https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli). Buka emulator QA dan periksa `adb devices`.
2. Di terminal Metro, aktifkan demo dan jalankan Metro.

   ```powershell
   $env:ESSENZA_LOCAL_DEMO = 'true'
   node node_modules/react-native/cli.js start --host 127.0.0.1 --port 8083
   ```

3. Di terminal kedua, arahkan emulator ke Metro dan pasang APK debug. Ganti `emulator-5558` dengan serial emulator QA dari `adb devices`. Gunakan panduan SDK dan JDK pada [setup Supabase](SUPABASE_SETUP.md#android-via-usb).

   ```powershell
   $emulatorSerial = 'emulator-5558'
   adb -s $emulatorSerial reverse tcp:8083 tcp:8083
   node node_modules/react-native/cli.js run-android --device $emulatorSerial --port 8083 --no-packager --active-arch-only
   maestro --device $emulatorSerial test .maestro
   ```

## Verifikasi SQL Supabase

Gunakan Supabase CLI, Docker, dan PostgreSQL client (`psql`). Dari root repo, jalankan stack lokal yang memuat migrasi di `backend/supabase`, kemudian jalankan tes akun pada database lokal.

```powershell
supabase start --workdir backend
psql 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' -v ON_ERROR_STOP=1 -f backend/supabase/tests/essenza_account_state.sql
```

Skrip SQL memakai dua akun fixture dalam satu transaksi yang dibatalkan dengan `ROLLBACK`. Tes memverifikasi isolasi akses antar akun, konflik revisi, penolakan snapshot yang tidak valid, dan penghapusan data ketika akun dihapus. Uji login Supabase di perangkat mengikuti [verifikasi Supabase](SUPABASE_SETUP.md#verifikasi).
