const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaults = getDefaultConfig(__dirname);
const config = {
  resolver: {
    // Gradle creates and removes native headers here while Metro is running.
    // These files are not JavaScript dependencies and must not be watched.
    blockList: [
      defaults.resolver.blockList,
      /[\\/]node_modules[\\/]react-native-fast-tflite[\\/]android[\\/]src[\\/]main[\\/]cpp[\\/]lib(?:[\\/].*)?$/,
    ].filter(Boolean),
    assetExts: [
      ...new Set([
        ...defaults.resolver.assetExts.filter(ext => ext !== 'svg'),
        'tflite',
      ]),
    ],
    sourceExts: [...defaults.resolver.sourceExts, 'svg'],
  },
  transformer: {
    babelTransformerPath: require.resolve('./scripts/metro-svg-transformer'),
  },
};

module.exports = mergeConfig(defaults, config);
