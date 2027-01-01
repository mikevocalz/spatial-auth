#!/usr/bin/env bash
# Check the actual APKs, not only the generated Gradle declarations.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/fixtures/android-host/android/app/build/outputs/apk"
analyzer="${ANDROID_HOME:?ANDROID_HOME is required}/cmdline-tools/latest/bin/apkanalyzer"
test -x "$analyzer" || { echo "Missing apkanalyzer: $analyzer" >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

for flavor in mobile quest pico androidXR; do
  apk="$(find "$out/$flavor/debug" -maxdepth 1 -type f -name '*.apk' -print -quit)"
  test -n "$apk" || { echo "Missing $flavor debug APK" >&2; exit 1; }
  "$analyzer" dex packages --defined-only "$apk" > "$tmp/$flavor.txt"
  grep -Fq 'expo.modules.spatialauth' "$tmp/$flavor.txt" || { echo "$flavor missing Spatial Auth" >&2; exit 1; }
  if [[ "$flavor" == quest ]]; then
    grep -Fq 'horizon.platform.users' "$tmp/$flavor.txt" || { echo 'Quest missing Meta users SDK' >&2; exit 1; }
  elif grep -Fq 'horizon.platform.users' "$tmp/$flavor.txt"; then
    echo "$flavor unexpectedly contains Meta users SDK" >&2; exit 1
  fi
  if [[ "$flavor" == androidXR ]]; then
    grep -Fq 'com.google.android.libraries.identity.googleid' "$tmp/$flavor.txt" || { echo 'Android XR missing Google ID SDK' >&2; exit 1; }
    grep -Fq 'androidx.credentials' "$tmp/$flavor.txt" || { echo 'Android XR missing Credential Manager' >&2; exit 1; }
  elif grep -Eq 'com\.google\.android\.libraries\.identity\.googleid|androidx\.credentials' "$tmp/$flavor.txt"; then
    echo "$flavor unexpectedly contains Google credential SDK" >&2; exit 1
  fi
  echo "$flavor APK: Spatial Auth present; provider classes isolated"
done
