const { withAppBuildGradle } = require('@expo/config-plugins');

module.exports = (config) => withAppBuildGradle(config, (mod) => {
  if (mod.modResults.language !== 'groovy') throw new Error('Expected Groovy');
  const original = mod.modResults.contents;
  const marker = /^android\s*\{/m;
  if (!marker.test(original)) throw new Error('Missing Android configuration');
  mod.modResults.contents = original.replace(marker, `android {
    flavorDimensions "device"
    productFlavors {
        mobile { dimension "device" }
        quest { dimension "device"; minSdkVersion 34 }
        pico { dimension "device" }
        androidXR { dimension "device" }
    }
`);
  return mod;
});
