module.exports = {
  name: 'Spatial Auth CI',
  slug: 'spatial-auth-ci',
  android: { package: 'dev.spatialauth.ci' },
  plugins: [
    './with-fixture-flavors.cjs',
    ['expo-spatial-auth/app.plugin', { metaHorizon: true, googleAndroidXR: true, googleFlavor: 'androidXR' }],
  ],
};
