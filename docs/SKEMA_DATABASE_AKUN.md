# Skema Database Supabase Essenza (Tahap 1: Login & Akun)

Dokumen ini menjelaskan rancangan data Supabase untuk login dan akun. Fitur lain, seperti Scent DNA, Wardrobe, dan Dupe Radar, akan dikembangkan pada tahap berikutnya.

## 1. Data yang Ditangani Supabase Auth

Supabase Auth mengelola identitas dan autentikasi pengguna, termasuk email, hash password, status verifikasi, serta identitas OAuth dan sesi. Tabel `auth.users` tidak perlu dibuat sendiri. Nomor HP dan penyedia OAuth hanya digunakan jika metode tersebut diaktifkan dan diintegrasikan.

Jangan simpan password di tabel buatan sendiri. Aplikasi menggunakan `supabase.auth.signUp()` untuk mendaftar dan `supabase.auth.signInWithPassword()` untuk login.

## 2. Tabel `profiles`

Setiap baris profil terhubung satu-satu dengan akun di `auth.users`.

| Kolom | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `id` | `uuid`, PK dan FK ke `auth.users.id` | Ya | Sama dengan ID akun Auth |
| `username` | `text`, unique | Tidak | Identitas unik untuk fitur komunitas |
| `display_name` | `text` | Tidak | Nama yang ditampilkan di aplikasi |
| `avatar_url` | `text` | Tidak | Alamat foto profil di Supabase Storage |
| `gender` | `text` | Tidak | `male`, `female`, atau `other` |
| `birth_date` | `date` | Tidak | Tanggal lahir untuk kebutuhan fitur yang relevan |
| `onboarding_completed` | `boolean`, default `false` | Ya | Status penyelesaian onboarding |
| `created_at` | `timestamptz`, default `now()` | Ya | Waktu profil dibuat |
| `updated_at` | `timestamptz`, default `now()` | Ya | Waktu profil terakhir diubah |

`username` dan `display_name` berbeda: nama tampilan boleh sama, sedangkan username digunakan sebagai identitas unik. Username opsional dan SQL di bawah belum mengisinya saat pendaftaran. Aturan penulisan dan apakah keunikan membedakan huruf besar dan kecil perlu ditentukan tim; `unique` di bawah membedakan huruf besar dan kecil.

Kolom `avatar_url` hanya menyimpan alamat foto. Penyimpanan foto membutuhkan bucket Supabase Storage, aturan akses, dan integrasi unggah di aplikasi.

## 3. SQL Rancangan

SQL berikut adalah rancangan untuk tabel `profiles`. Sebelum diterapkan pada proyek yang sudah ada, tinjau tabel `essenza_profiles` dan trigger terkait agar tidak ada dua sumber profil yang membingungkan. Trigger pendaftaran hanya membuat profil untuk akun baru; akun testing yang sudah ada perlu dibuatkan baris profil atau dibuat ulang.

```sql
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  gender text check (gender in ('male', 'female', 'other')),
  birth_date date,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username, display_name, avatar_url, gender, birth_date, onboarding_completed)
  on public.profiles to authenticated;

create policy "Lihat profil sendiri" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy "Ubah profil sendiri" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data->>'display_name');
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.handle_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger on_profile_updated
  before update on public.profiles
  for each row execute function public.handle_updated_at();
```

Uji trigger untuk pendaftaran email dan Google. Metadata akun Google bisa memakai nama field yang berbeda; trigger saat ini hanya membaca `display_name`. Kegagalan trigger dapat menyebabkan pendaftaran gagal.

## 4. Contoh Pemakaian di React Native

**Daftar akun:**

```js
const { data, error } = await supabase.auth.signUp({
  email,
  password,
  options: { data: { display_name: displayName } },
});
if (error) throw error;
```

**Login dan ambil profil:**

```js
const { data, error } = await supabase.auth.signInWithPassword({
  email,
  password,
});
if (error) throw error;

const { data: profile, error: profileError } = await supabase
  .from('profiles')
  .select('*')
  .eq('id', data.user.id)
  .maybeSingle();
if (profileError) throw profileError;
if (!profile) throw new Error('Profil akun belum tersedia.');

if (!profile.onboarding_completed) {
  // Arahkan ke onboarding.
}
```

Contoh ini belum otomatis menggantikan alur aplikasi. Saat ini aplikasi membaca nama dan `onboarded` dari snapshot `essenza_account_state`. Kode pembacaan dan penyimpanan perlu disesuaikan agar `profiles` menjadi sumber yang disepakati dan statusnya tidak bertentangan dengan snapshot. Koleksi dan data lainnya dapat tetap disimpan dalam snapshot untuk sementara.

Aplikasi saat ini juga memungkinkan pengguna melewati pilihan aroma melalui “Explore Essenza” dan tetap menandai onboarding selesai. Jika pilihan Bubble harus wajib, perilaku tersebut perlu diubah.

## 5. Rencana Tahap Berikutnya

| Tabel | Fungsi |
|---|---|
| `scent_preferences` | Hasil pilihan aroma saat onboarding (Scent DNA) |
| `perfumes` | Katalog parfum dan notes |
| `wardrobe_items` | Koleksi pengguna dengan status Have / Had / Want |
| `dupe_votes` | Vote kemiripan dari komunitas |

Nama tabel dan struktur ini masih berupa rencana. Bio dan preferensi aroma yang saat ini digunakan aplikasi perlu dipertimbangkan saat menentukan pemindahan data pada tahap berikutnya.
