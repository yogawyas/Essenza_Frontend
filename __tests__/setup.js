jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));
// UI tests use plaintext fixtures; demo-storage.test.js verifies the real adapter.
jest.mock('../src/storage/demoStorage', () => ({
  demoStorage: require('@react-native-async-storage/async-storage').default,
}));
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
