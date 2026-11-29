const { mergeConfig } = require('@react-native/metro-config');
const config = require('./metro.config');
const { readPublicConfig } = require('./backend/client/publicConfig.build');
const sharedDevelopment = require('./backend/client/supabaseDevelopment.json');

const releaseConfig = readPublicConfig(__dirname);
if (releaseConfig.error) {
  throw new Error(releaseConfig.error);
}
if (
  !releaseConfig.url ||
  releaseConfig.localHttp ||
  releaseConfig.developmentDefault ||
  releaseConfig.url === new URL(sharedDevelopment.url).origin
) {
  throw new Error(
    'Configure an explicit HTTPS Supabase project distinct from the shared development project for an Android release.',
  );
}

module.exports = mergeConfig(config, {
  transformer: {
    minifierPath: require.resolve('./scripts/metro-release-minifier'),
  },
});
