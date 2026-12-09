// QA: validasi login dan register.
// Supabase tidak pernah dipanggil sungguhan; client.auth di bawah adalah mock.
import { AuthRepository, DUMMY_ACCOUNT } from '../src/storage/auth';
import { SupabaseAuthRepository } from '../backend/client/auth';

jest.mock('../backend/client/pkceCrypto', () => ({
  ensurePkceCrypto: jest.fn(),
  ensureSecureRandom: jest.fn(),
}));

const memoryStorage = () => {
  const data = new Map();
  return {
    data,
    getItem: jest.fn(async key => data.get(key) ?? null),
    setItem: jest.fn(async (key, value) => {
      data.set(key, value);
    }),
    removeItem: jest.fn(async key => {
      data.delete(key);
    }),
  };
};

const supabaseSession = (overrides = {}) => ({
  access_token: 'token',
  user: {
    id: 'user-1',
    email: 'ana@example.com',
    user_metadata: { display_name: 'Ana' },
    ...overrides,
  },
});

function mockSupabaseAuth() {
  return {
    signInWithPassword: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(async () => ({ error: null })),
    getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
  };
}

function supabaseRepository(auth = mockSupabaseAuth()) {
  const repo = new SupabaseAuthRepository(
    { auth },
    memoryStorage(),
    { url: 'https://example.supabase.co', publishableKey: 'public-key' },
    null,
  );
  return { repo, auth };
}

describe('Login lokal (akun demo)', () => {
  const repo = new AuthRepository(memoryStorage());

  test('AUTH-01 login berhasil dengan kredensial demo yang benar', () => {
    expect(repo.signIn(DUMMY_ACCOUNT.email, DUMMY_ACCOUNT.password)).toEqual({
      mode: 'dummy',
      email: 'essenza@test.com',
      name: 'Explorer',
    });
  });

  test('AUTH-02 email dinormalisasi (spasi & huruf besar) sebelum dicek', () => {
    expect(
      repo.signIn('  ESSENZA@Test.com ', DUMMY_ACCOUNT.password).email,
    ).toBe('essenza@test.com');
  });

  test.each([
    ['password salah', DUMMY_ACCOUNT.email, 'salah123'],
    ['email tidak terdaftar', 'orang@lain.com', DUMMY_ACCOUNT.password],
    ['field kosong', '', ''],
  ])('AUTH-03 login ditolak: %s', (_, email, password) => {
    expect(() => repo.signIn(email, password)).toThrow(
      'Incorrect email or password.',
    );
  });
});

describe('Register lokal', () => {
  const repo = new AuthRepository(memoryStorage());

  test('AUTH-04 register valid mengembalikan sesi dengan nama & email ternormalisasi', () => {
    expect(
      repo.register('  Ana  ', ' Ana@Example.COM ', 'rahasia12', 'rahasia12'),
    ).toEqual({ mode: 'dummy', name: 'Ana', email: 'ana@example.com' });
  });

  test.each([
    ['username kosong', '   ', 'a@b.co', 'rahasia12', 'rahasia12', 'Enter a username between 1 and 40 characters.'],
    ['username 41 karakter', 'a'.repeat(41), 'a@b.co', 'rahasia12', 'rahasia12', 'Enter a username between 1 and 40 characters.'],
    ['email tanpa @', 'Ana', 'ana.example.com', 'rahasia12', 'rahasia12', 'Enter a valid email address.'],
    ['email tanpa domain', 'Ana', 'ana@example', 'rahasia12', 'rahasia12', 'Enter a valid email address.'],
    ['password 7 karakter', 'Ana', 'a@b.co', '1234567', '1234567', 'Use at least 8 characters.'],
    ['konfirmasi password beda', 'Ana', 'a@b.co', 'rahasia12', 'rahasia13', 'Passwords do not match.'],
  ])('AUTH-05 register ditolak: %s', (_, name, email, pass, confirm, message) => {
    expect(() => repo.register(name, email, pass, confirm)).toThrow(message);
  });

  test('AUTH-06 batas tepat: username 40 karakter & password 8 karakter diterima', () => {
    expect(
      repo.register('a'.repeat(40), 'a@b.co', '12345678', '12345678').name,
    ).toHaveLength(40);
  });
});

describe('Login/Register Supabase (mock)', () => {
  test('AUTH-07 login Supabase mengirim email ternormalisasi dan memetakan sesi', async () => {
    const { repo, auth } = supabaseRepository();
    auth.signInWithPassword.mockResolvedValue({
      data: { session: supabaseSession() },
      error: null,
    });
    await expect(repo.signIn(' Ana@Example.com ', 'rahasia12')).resolves.toEqual({
      mode: 'supabase',
      userId: 'user-1',
      email: 'ana@example.com',
      name: 'Ana',
    });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@example.com',
      password: 'rahasia12',
    });
  });

  test.each([
    ['invalid_credentials', 'Incorrect email or password.'],
    ['email_not_confirmed', 'Confirm your email before signing in.'],
    ['over_request_rate_limit', 'Too many requests. Wait a moment and try again.'],
    ['unexpected_failure', 'Could not sign in. Check your connection and try again.'],
  ])('AUTH-08 error Supabase "%s" diterjemahkan ke pesan pengguna', async (code, message) => {
    const { repo, auth } = supabaseRepository();
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code } });
    await expect(repo.signIn('ana@example.com', 'x')).rejects.toThrow(message);
  });

  test('AUTH-09 koneksi gagal (exception) saat login menampilkan pesan koneksi', async () => {
    const { repo, auth } = supabaseRepository();
    auth.signInWithPassword.mockRejectedValue(new TypeError('Network request failed'));
    await expect(repo.signIn('ana@example.com', 'x')).rejects.toThrow(
      'Could not sign in. Check your connection and try again.',
    );
  });

  test('AUTH-10 register Supabase yang tidak valid ditolak sebelum memanggil server', async () => {
    const { repo, auth } = supabaseRepository();
    await expect(repo.register('Ana', 'bukan-email', 'rahasia12', 'rahasia12')).rejects.toThrow(
      'Enter a valid email address.',
    );
    await expect(repo.register('Ana', 'a@b.co', 'rahasia12', 'beda12345')).rejects.toThrow(
      'Passwords do not match.',
    );
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  test('AUTH-11 register Supabase valid mengirim display_name dan memakai fallback nama dari email', async () => {
    const { repo, auth } = supabaseRepository();
    auth.signUp.mockResolvedValue({
      data: { session: supabaseSession({ user_metadata: {} }) },
      error: null,
    });
    const session = await repo.register(' Ana ', 'Ana@Example.com', 'rahasia12', 'rahasia12');
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'ana@example.com',
      password: 'rahasia12',
      options: { data: { display_name: 'Ana' } },
    });
    expect(session.name).toBe('ana');
  });

  test('AUTH-12 register Supabase dengan password lemah menampilkan pesan khusus', async () => {
    const { repo, auth } = supabaseRepository();
    auth.signUp.mockResolvedValue({ data: {}, error: { code: 'weak_password' } });
    await expect(repo.register('Ana', 'a@b.co', 'rahasia12', 'rahasia12')).rejects.toThrow(
      'Choose a stronger password.',
    );
  });
});
