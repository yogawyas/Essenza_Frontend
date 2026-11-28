jest.mock('../backend/client/publicConfig', () => ({
  __esModule: true,
  default: {
    url: 'https://example.supabase.co',
    publishableKey: 'sb_publishable_test',
    developmentDefault: true,
  },
}));
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({})) }));
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'test' },
}));

test('release builds can connect using the shared development configuration', () => {
  const originalDev = global.__DEV__;
  global.__DEV__ = false;
  try {
    const { getSupabase } = require('../backend/client/supabase');
    const { createClient } = require('@supabase/supabase-js');
    expect(getSupabase()).toBeDefined();
    expect(createClient).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'sb_publishable_test',
      expect.any(Object),
    );
  } finally {
    global.__DEV__ = originalDev;
  }
});
