// QA: bookmark, log wear, preferensi Like/Avoid, scentlist, edit profil,
// statistik pemakaian, serta logout dan reset data.
// Katalog editorial berisi satu kurator agar alur bookmark scentlist publik bisa diuji
// (di build saat ini CURATORS dan EDITORIAL_LISTS kosong).
import { CATALOG } from '../src/domain/catalog';
import { createInitialState, LOCAL_USER_ID } from '../src/domain/models';
import { reduceState } from '../src/domain/state';
import { journalPerfumes } from '../src/domain/journal';
import { weeklyRecap } from '../src/domain/today';
import { recommend } from '../src/domain/recommendations';
import { LocalRepository } from '../src/storage/repository';
import { AuthRepository, AUTH_SESSION_KEY } from '../src/storage/auth';
import { AccountRepository } from '../backend/client/AccountRepository';
import { SupabaseAuthRepository } from '../backend/client/auth';

jest.mock('../backend/client/pkceCrypto', () => ({
  ensurePkceCrypto: jest.fn(),
  ensureSecureRandom: jest.fn(),
}));
jest.mock('../src/domain/catalog', () => {
  const actual = jest.requireActual('../src/domain/catalog');
  return {
    ...actual,
    CURATORS: [{ id: 'curator-1', name: 'Curator' }],
    EDITORIAL_LISTS: [
      {
        id: 'editorial-1',
        authorId: 'curator-1',
        title: 'Editor picks',
        description: '',
        visibility: 'public',
        items: [],
      },
    ],
  };
});

const [A, B, C] = CATALOG;
const apply = (state, ...actions) =>
  actions.reduce((current, action) => reduceState(current, action), state);
const initial = () => createInitialState();
const profile = (changes = {}) => ({
  id: LOCAL_USER_ID,
  name: 'Ana',
  bio: '',
  likes: [],
  avoids: [],
  ...changes,
});
const list = (changes = {}) => ({
  id: 'list-1',
  authorId: LOCAL_USER_ID,
  title: 'Daily',
  description: '',
  visibility: 'private',
  items: [],
  updatedAt: '2025-04-01T00:00:00.000Z',
  ...changes,
});
const wearLog = (changes = {}) => ({
  id: 'wear-1',
  fragranceId: A.id,
  wornAt: '2025-04-08T09:00:00.000Z',
  occasion: 'Kerja',
  note: '',
  ...changes,
});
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

describe('Bookmark', () => {
  test('BKM-01 bookmark parfum (favorite) bisa ditambah lalu dilepas', () => {
    const on = apply(initial(), { type: 'favorite', fragranceId: A.id });
    expect(on.favorites).toEqual([A.id]);
    const off = reduceState(on, { type: 'favorite', fragranceId: A.id });
    expect(off.favorites).toEqual([]);
  });

  test('BKM-02 bookmark parfum yang tidak ada di katalog ditolak', () => {
    expect(() =>
      reduceState(initial(), { type: 'favorite', fragranceId: 'tidak-ada' }),
    ).toThrow('Fragrance unavailable.');
  });

  test('BKM-03 bookmark scentlist publik milik kurator lain bisa di-toggle', () => {
    const saved = reduceState(initial(), { type: 'bookmark', id: 'editorial-1' });
    expect(saved.savedListIds).toEqual(['editorial-1']);
    expect(
      reduceState(saved, { type: 'bookmark', id: 'editorial-1' }).savedListIds,
    ).toEqual([]);
  });

  test('BKM-04 bookmark scentlist milik sendiri atau yang tidak ada ditolak', () => {
    const own = apply(initial(), { type: 'saveList', list: list({ visibility: 'public' }) });
    expect(() => reduceState(own, { type: 'bookmark', id: 'list-1' })).toThrow(
      'This scentlist cannot be saved.',
    );
    expect(() => reduceState(own, { type: 'bookmark', id: 'hilang' })).toThrow(
      'This scentlist cannot be saved.',
    );
  });

  test('BKM-05 memblokir kurator menghapus bookmark scentlist miliknya', () => {
    const state = apply(
      initial(),
      { type: 'bookmark', id: 'editorial-1' },
      { type: 'block', authorId: 'curator-1' },
    );
    expect(state.savedListIds).toEqual([]);
  });
});

describe('Log wear', () => {
  test('WEAR-01 log valid tersimpan dan diurutkan dari yang terbaru', () => {
    const state = apply(
      initial(),
      { type: 'wear', log: wearLog({ id: 'w1', wornAt: '2025-04-01T09:00:00.000Z' }) },
      { type: 'wear', log: wearLog({ id: 'w2', wornAt: '2025-04-05T09:00:00.000Z' }) },
    );
    expect(state.logs.map(log => log.id)).toEqual(['w2', 'w1']);
  });

  test.each([
    ['tanggal di masa depan', { wornAt: new Date(Date.now() + 3600000).toISOString() }],
    ['tanggal tidak valid', { wornAt: 'kemarin' }],
    ['occasion tidak dikenal', { occasion: 'Pesta' }],
    ['catatan 281 karakter', { note: 'x'.repeat(281) }],
  ])('WEAR-02 log ditolak: %s', (_, changes) => {
    expect(() => reduceState(initial(), { type: 'wear', log: wearLog(changes) })).toThrow(
      'Check the wear date, occasion, and notes.',
    );
  });

  test('WEAR-03 catatan tepat 280 karakter diterima', () => {
    expect(
      reduceState(initial(), { type: 'wear', log: wearLog({ note: 'x'.repeat(280) }) }).logs,
    ).toHaveLength(1);
  });

  test('WEAR-04 log untuk parfum yang tidak ada ditolak', () => {
    expect(() =>
      reduceState(initial(), { type: 'wear', log: wearLog({ fragranceId: 'tidak-ada' }) }),
    ).toThrow('Fragrance unavailable.');
  });

  test('WEAR-05 menyimpan ulang id yang sama mengedit log, deleteWear menghapusnya', () => {
    const edited = apply(
      initial(),
      { type: 'wear', log: wearLog() },
      { type: 'wear', log: wearLog({ occasion: 'Malam', note: 'Dinner' }) },
    );
    expect(edited.logs).toEqual([wearLog({ occasion: 'Malam', note: 'Dinner' })]);
    expect(reduceState(edited, { type: 'deleteWear', id: 'wear-1' }).logs).toEqual([]);
  });
});

describe('Preferensi aroma Like/Avoid', () => {
  test('PREF-01 like dan avoid yang valid tersimpan', () => {
    const state = reduceState(initial(), {
      type: 'profile',
      profile: profile({ likes: ['citrus', 'rose'], avoids: ['oud'] }),
    });
    expect(state.profile.likes).toEqual(['citrus', 'rose']);
    expect(state.profile.avoids).toEqual(['oud']);
  });

  test('PREF-02 aroma yang sama di Like dan Avoid ditolak', () => {
    expect(() =>
      reduceState(initial(), {
        type: 'profile',
        profile: profile({ likes: ['vanilla'], avoids: ['vanilla'] }),
      }),
    ).toThrow('Choose different notes for likes and avoids.');
  });

  test('PREF-03 aroma di luar daftar yang didukung ditolak', () => {
    expect(() =>
      reduceState(initial(), {
        type: 'profile',
        profile: profile({ likes: ['bensin'] }),
      }),
    ).toThrow('Choose different notes for likes and avoids.');
  });

  test('PREF-04 rekomendasi menyaring accord Avoid dan mengutamakan accord Like', () => {
    const state = reduceState(initial(), {
      type: 'profile',
      profile: profile({ likes: ['citrus'], avoids: ['woody'] }),
    });
    const results = recommend(state, 'explore', 'Kerja');
    expect(results.length).toBeGreaterThan(0);
    expect(results.some(r => r.fragrance.accords.includes('woody'))).toBe(false);
    expect(results[0].fragrance.accords).toContain('citrus');
  });
});

describe('Scentlist', () => {
  test('LIST-01 scentlist valid dibuat dan judulnya di-trim', () => {
    const state = reduceState(initial(), { type: 'saveList', list: list({ title: '  Daily  ' }) });
    expect(state.lists[0].title).toBe('Daily');
  });

  test.each([
    ['judul kosong', { title: '   ' }],
    ['judul 61 karakter', { title: 'a'.repeat(61) }],
    ['deskripsi 241 karakter', { description: 'a'.repeat(241) }],
    ['visibilitas tidak valid', { visibility: 'friends' }],
  ])('LIST-02 scentlist ditolak: %s', (_, changes) => {
    expect(() => reduceState(initial(), { type: 'saveList', list: list(changes) })).toThrow(
      'Check the scentlist name, description, and visibility.',
    );
  });

  test('LIST-03 batas tepat: judul 60 dan deskripsi 240 karakter diterima', () => {
    const state = reduceState(initial(), {
      type: 'saveList',
      list: list({ title: 'a'.repeat(60), description: 'b'.repeat(240) }),
    });
    expect(state.lists).toHaveLength(1);
  });

  test('LIST-04 menambah parfum ke scentlist berhasil', () => {
    const state = apply(
      initial(),
      { type: 'saveList', list: list() },
      { type: 'addListPerfume', id: 'list-1', fragranceId: A.id, updatedAt: 'now' },
      { type: 'addListPerfume', id: 'list-1', fragranceId: B.id, updatedAt: 'now' },
    );
    expect(state.lists[0].items).toEqual([
      { fragranceId: A.id, note: '' },
      { fragranceId: B.id, note: '' },
    ]);
  });

  test('LIST-05 menambah parfum duplikat tidak mengubah state (no-op)', () => {
    const before = apply(
      initial(),
      { type: 'saveList', list: list() },
      { type: 'addListPerfume', id: 'list-1', fragranceId: A.id, updatedAt: 'now' },
    );
    const after = reduceState(before, {
      type: 'addListPerfume',
      id: 'list-1',
      fragranceId: A.id,
      updatedAt: 'later',
    });
    expect(after).toBe(before);
  });

  test('LIST-06 menyimpan scentlist dengan item duplikat ditolak', () => {
    const items = [
      { fragranceId: A.id, note: '' },
      { fragranceId: A.id, note: 'lagi' },
    ];
    expect(() => reduceState(initial(), { type: 'saveList', list: list({ items }) })).toThrow(
      'A fragrance can appear only once per scentlist.',
    );
  });

  test('LIST-07 catatan item maks 160 karakter', () => {
    const ok = list({ items: [{ fragranceId: A.id, note: 'n'.repeat(160) }] });
    expect(reduceState(initial(), { type: 'saveList', list: ok }).lists).toHaveLength(1);
    const tooLong = list({ items: [{ fragranceId: A.id, note: 'n'.repeat(161) }] });
    expect(() => reduceState(initial(), { type: 'saveList', list: tooLong })).toThrow(
      'Use up to 160 characters for a note.',
    );
  });

  test('LIST-08 menambah ke scentlist yang tidak ada ditolak', () => {
    expect(() =>
      reduceState(initial(), { type: 'addListPerfume', id: 'hilang', fragranceId: A.id }),
    ).toThrow('This scentlist is no longer available.');
  });

  test('LIST-09 scentlist atas nama pengguna lain / editorial tidak bisa disimpan', () => {
    expect(() =>
      reduceState(initial(), { type: 'saveList', list: list({ authorId: 'curator-1' }) }),
    ).toThrow('You can edit your own scentlists.');
  });

  test('LIST-10 menghapus parfum dari scentlist dan menghapus scentlist', () => {
    const state = apply(
      initial(),
      { type: 'saveList', list: list({ items: [{ fragranceId: A.id, note: '' }] }) },
      { type: 'removeListPerfume', id: 'list-1', fragranceId: A.id, updatedAt: 'now' },
    );
    expect(state.lists[0].items).toEqual([]);
    expect(reduceState(state, { type: 'deleteList', id: 'list-1' }).lists).toEqual([]);
  });
});

describe('Edit profil', () => {
  test('PROF-01 nama di-trim dan flag onboarded di-set', () => {
    const state = reduceState(initial(), {
      type: 'profile',
      profile: profile({ name: '  Ana  ', bio: 'Suka citrus' }),
      onboard: true,
    });
    expect(state.profile.name).toBe('Ana');
    expect(state.profile.bio).toBe('Suka citrus');
    expect(state.onboarded).toBe(true);
  });

  test.each([
    ['nama kosong', { name: '  ' }],
    ['nama 41 karakter', { name: 'a'.repeat(41) }],
    ['bio 161 karakter', { bio: 'b'.repeat(161) }],
    ['id profil diganti', { id: 'orang-lain' }],
  ])('PROF-02 profil ditolak: %s', (_, changes) => {
    expect(() => reduceState(initial(), { type: 'profile', profile: profile(changes) })).toThrow(
      'Use 1–40 characters for your name and up to 160 for your bio.',
    );
  });

  test('PROF-03 batas tepat: nama 40 dan bio 160 karakter diterima', () => {
    const state = reduceState(initial(), {
      type: 'profile',
      profile: profile({ name: 'a'.repeat(40), bio: 'b'.repeat(160) }),
    });
    expect(state.profile.name).toHaveLength(40);
  });
});

describe('Statistik pemakaian', () => {
  const local = value => new Date(value).toISOString();
  const now = new Date('2025-04-10T12:00:00');
  const state = {
    ...initial(),
    shelf: [{ fragranceId: C.id, status: 'have', format: 'Full bottle' }],
    logs: [
      wearLog({ id: '1', fragranceId: A.id, wornAt: local('2025-04-10T08:00:00') }),
      wearLog({ id: '2', fragranceId: A.id, wornAt: local('2025-04-09T08:00:00') }),
      wearLog({ id: '3', fragranceId: B.id, wornAt: local('2025-04-08T08:00:00') }),
      wearLog({ id: '4', fragranceId: B.id, wornAt: local('2025-04-01T08:00:00') }),
      wearLog({ id: '5', fragranceId: A.id, wornAt: local('2025-04-11T08:00:00') }),
    ],
  };

  test('STAT-01 jumlah pemakaian dihitung per parfum, termasuk status rak', () => {
    const rows = new Map(journalPerfumes(state).map(row => [row.fragrance.id, row]));
    expect(rows.get(A.id).logs).toHaveLength(3);
    expect(rows.get(B.id).logs).toHaveLength(2);
    expect(rows.get(C.id)).toMatchObject({ status: 'have', logs: [] });
  });

  test('STAT-02 rekap mingguan: 7 hari terakhir, tanpa log masa depan', () => {
    expect(weeklyRecap(state, now)).toEqual({
      days: 3,
      total: 3,
      unique: 2,
      ready: true,
      top: A.id,
    });
  });

  test('STAT-03 rekap belum "ready" bila pemakaian < 3 hari', () => {
    const sparse = { ...state, logs: state.logs.slice(0, 2) };
    expect(weeklyRecap(sparse, now)).toMatchObject({ days: 2, ready: false });
  });

  test('STAT-04 log untuk parfum yang sudah tidak ada di katalog diabaikan', () => {
    const ghost = { ...initial(), logs: [wearLog({ fragranceId: 'hilang' })] };
    expect(journalPerfumes(ghost)).toEqual([]);
  });
});

describe('Logout dan reset data', () => {
  test('RST-01 action reset mengembalikan state awal', () => {
    const dirty = apply(
      initial(),
      { type: 'profile', profile: profile(), onboard: true },
      { type: 'favorite', fragranceId: A.id },
      { type: 'wear', log: wearLog() },
      { type: 'saveList', list: list() },
    );
    expect(reduceState(dirty, { type: 'reset' })).toEqual(createInitialState());
  });

  test('RST-02 reset lokal ditulis ke storage dan bertahan setelah load ulang', async () => {
    const storage = memoryStorage();
    const repo = new LocalRepository(storage);
    await repo.load();
    await repo.dispatch({ type: 'favorite', fragranceId: A.id });
    await repo.dispatch({ type: 'reset' });
    const reloaded = await new LocalRepository(storage).load();
    expect(reloaded).toEqual(createInitialState());
  });

  test('RST-03 bila penyimpanan gagal, state lama tidak berubah', async () => {
    const storage = memoryStorage();
    const repo = new LocalRepository(storage);
    await repo.load();
    storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(repo.dispatch({ type: 'favorite', fragranceId: A.id })).rejects.toThrow('disk full');
    expect(repo.state.favorites).toEqual([]);
  });

  test('RST-04 reset akun Supabase dikirim lewat RPC dengan revisi yang diharapkan', async () => {
    const saved = apply(initial(), { type: 'favorite', fragranceId: A.id });
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { state: saved, revision: 4 }, error: null }) }),
        }),
      }),
      rpc: jest.fn(async () => ({ data: 5, error: null })),
    };
    const repo = new AccountRepository(client, { userId: 'user-1', name: 'Ana' });
    await repo.load();
    const next = await repo.dispatch({ type: 'reset' });
    expect(client.rpc).toHaveBeenCalledWith('save_essenza_account_state', {
      p_state: createInitialState(),
      p_expected_revision: 4,
      p_expected_user_id: 'user-1',
    });
    expect(next.favorites).toEqual([]);
    expect(repo.revision).toBe(5);
  });

  test('RST-05 reset akun gagal karena konflik revisi → data terbaru dimuat ulang', async () => {
    const maybeSingle = jest.fn(async () => ({ data: { state: initial(), revision: 1 }, error: null }));
    const client = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
      rpc: jest.fn(async () => ({ data: null, error: { code: '40001' } })),
    };
    const repo = new AccountRepository(client, { userId: 'user-1', name: 'Ana' });
    await repo.load();
    await expect(repo.dispatch({ type: 'favorite', fragranceId: A.id })).rejects.toThrow(
      'Your account changed on another device.',
    );
    expect(maybeSingle).toHaveBeenCalledTimes(2);
  });

  test('LOGOUT-01 logout lokal menghapus sesi tetapi tidak menghapus data koleksi', async () => {
    const storage = memoryStorage();
    storage.data.set('@essenza/b2c-v1', 'koleksi');
    const auth = new AuthRepository(storage);
    await auth.saveSession({ mode: 'dummy', email: 'essenza@test.com', name: 'Explorer' });
    expect((await auth.load()).session).not.toBeNull();
    await auth.signOut();
    expect(storage.data.has(AUTH_SESSION_KEY)).toBe(false);
    expect(storage.data.get('@essenza/b2c-v1')).toBe('koleksi');
    expect((await auth.load()).session).toBeNull();
  });

  test('LOGOUT-02 logout Supabase memanggil signOut scope lokal', async () => {
    const auth = { signOut: jest.fn(async () => ({ error: null })) };
    const repo = new SupabaseAuthRepository({ auth }, memoryStorage(), { url: 'https://x.supabase.co' }, null);
    await repo.signOut();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('LOGOUT-03 logout Supabase yang gagal menampilkan pesan coba lagi', async () => {
    const auth = { signOut: jest.fn(async () => ({ error: { code: 'unexpected' } })) };
    const repo = new SupabaseAuthRepository({ auth }, memoryStorage(), { url: 'https://x.supabase.co' }, null);
    await expect(repo.signOut()).rejects.toThrow('Could not log out. Please try again.');
  });
});
