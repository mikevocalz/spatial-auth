# Changelog

## Unreleased

### PICO

- `createPicoOpenApiExchange` in `spatial-auth/pico-server` redeems a headset authorization code with PICO's documented account-linking endpoints (`/passport/open/access_token/`, then `/passport/open/userinfo/`), on the global or mainland China host. The subject comes only from PICO's response. Every error, incomplete response or profile mismatch fails closed. An optional atomic `claimCode` hook rejects replays before they reach PICO.
- PICO profile fields: the verified nickname and HTTPS avatar URL become the Better Auth user's `name` and `image`, and PICO's granted scopes are stored on the account row. The profile's `client_key` must match the App ID. New option `spatialAuth({ profileSync: 'if-empty' | 'always' | 'never' })` (default `if-empty`) controls updates to existing users. `/spatial-auth/sign-in` now returns `user.image`, and `/spatial-auth/link` returns the user's `id`, `name` and `image`.
- Tested with a real PICO account: email sign-in, link PICO, then PICO sign-in returned the same user on the PICO emulator, and linking returned 200 on a PICO 4 Ultra. The avatar URL and `user_info` scope were stored.

### Dependencies and validation

- Moved `expo-spatial-auth` to **Expo SDK 59** (`expo` 59.0.7, `expo-modules-core` 59.0.6, `@expo/config-plugins` 59.0.4) and its bundled React Native 0.89.1. The peer ranges are now `expo >=59.0.7 <60` and `react-native >=0.89.1 <0.90`; SDK 58 hosts should stay on the previous release.
- Updated Google ID to 1.2.1, which the Kotlin 2.3 toolchain in SDK 59 can read. Regenerating a prior prebuild replaces the old 1.1.1 pin in place. Credential Manager stays on 1.6.0, the latest stable release.
- Android CI now prebuilds from the SDK 59 bare template with NDK 28.2 (compileSdk 37, AGP 9.2, Kotlin 2.3.21).
- Better Auth and its core stay pinned together at 1.7.32.
- **Fix:** release (R8-minified) host builds failed with "Missing class" errors for the Meta Horizon and Google ID SDKs, which are `compileOnly` and present only in their own flavors. The module now ships `consumer-rules.pro` (`-dontwarn` for the optional SDKs, plus `-keepnames` for the classes its runtime probes look up). CI now assembles release builds of all four flavors.
- Updated Jest and ESLint to their current compatible releases and migrated ESLint to flat configuration.
- Added dependency audits, a signed local Google OIDC fixture, and an Android host build/APK isolation gate.

### Providers

- **Google Android XR:** still uses the host's existing Better Auth `google` provider. Real Credential Manager and device acceptance remain required.
- **Snap Specs:** the trusted one-use handoff contract is unchanged. A configured Snap Cloud project and physical Specs validation remain required before enabling it.
