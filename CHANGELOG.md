# Changelog

## Unreleased

### Dependencies and validation

- Updated Better Auth and its core together to 1.7.32, Expo SDK 58 to 58.1.5, and the Expo-bundled React Native version to 0.88.2.
- Updated Jest and ESLint to their current compatible releases and migrated ESLint to flat configuration.
- Added dependency audits to CI and a signed local Google OIDC fixture covering link, conflict and reauthentication.

### Providers

- **Google Android XR:** still uses the host's existing Better Auth `google` provider. Real Credential Manager and device acceptance remain required.
- **Snap Specs:** the trusted one-use handoff contract is unchanged. A configured Snap Cloud project and physical Specs validation remain required before enabling it.
