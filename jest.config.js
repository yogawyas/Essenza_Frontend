module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/__tests__/setup.js'],
  testMatch: ['**/__tests__/**/*.test.js'],
  moduleNameMapper: { '\\.svg$': '<rootDir>/__tests__/svgMock.js' },
  collectCoverageFrom: [
    'src/**/*.js',
    'backend/client/**/*.js',
    'backend/supabase/functions/**/*.js',
  ],
  coverageThreshold: {
    global: {
      statements: 55,
      branches: 50,
      functions: 40,
      lines: 55,
    },
  },
  // Native component transforms can take longer on a cold Windows cache.
  testTimeout: 30000,
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native[^/]*|@react-native[^/]*|@react-navigation|@noble/(hashes|ciphers))/)',
  ],
};
