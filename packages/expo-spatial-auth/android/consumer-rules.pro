# expo-spatial-auth consumer R8/ProGuard rules.
#
# The Meta Horizon and Google identity SDKs are compileOnly dependencies of this
# module. The config plugin adds each SDK only to the build flavor that may use
# it (Meta -> quest, Google -> mobile or the configured Android XR flavor), so
# every other flavor is expected to lack these classes. The bridges that
# reference them run only after a runtime capability probe succeeds.
-dontwarn horizon.**
-dontwarn com.google.android.libraries.identity.googleid.**
-dontwarn androidx.credentials.**

# Capability probes look these classes up by name with Class.forName.
-keepnames class horizon.platform.users.Users
-keepnames class androidx.credentials.CredentialManager
-keepnames class com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
