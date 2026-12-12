# Getting ready for Google Play

The Android app is the same web build as the iPhone app, wrapped by Capacitor in `android/`. This page is the
technical reference. The step-by-step checklist for ian, the listing text and the Data safety answers are in the
"Google Play launch pack" doc in the project.

## What's in the Android project

- **Package** `com.seewhatsinhere.app`, version name 1.1, `versionCode` 1. Every upload needs a higher
  `versionCode`: pass `-PversionCode=N` to Gradle.
- **Release signing** from `android/keystore.properties` (never committed), which names the upload key file:
  ```
  storeFile=upload-key.jks
  storePassword=…
  keyAlias=upload
  keyPassword=…
  ```
  Google re-signs the app with its own key (Play App Signing); ours is only the upload key, so a lost one can be
  reset through Play Console support. Still keep a copy of the `.jks` and the passwords somewhere safe.
- **Firebase**: `android/app/google-services.json` (never committed) switches on push. `bundleRelease` stops with
  a clear message if it, or the signing file, is missing.
- **Permissions**: camera (label photos), notifications (Android 13+ asks when someone turns on a bell), NFC (from
  `native/sticker-nfc`). Google's advertising id is removed. Camera and NFC are optional hardware.
- **Links**: `https://seewhatsinhere.com` `/l/`, `/invite/`, `/join/`, `/join-place/`, `/join-club/` open the app
  (Android App Links, `autoVerify`). A written NFC sticker opens the place directly (`NDEF_DISCOVERED`);
  `MainActivity` hands it to Capacitor as a normal link. App Links only skip the "open with" question once
  `public/.well-known/assetlinks.json` lists the signing key's SHA-256 (see below).
- **Icons and launch screen**: `node scripts/brand/render-android.mjs` redraws the adaptive icon (with a monochrome
  layer for themed icons), older round/square icons, the white status-bar icon `ic_stat_notify`, the Android 12+
  launch icon and the older full-screen launch pictures.
- **Portrait only**, like the iPhone app. Android 16 ignores this on tablets and foldables.

## Notifications on Android

`send-notifications` sends to Google (Firebase Cloud Messaging HTTP v1) for any phone whose address isn't Apple's
64-hex shape (`supabase/functions/send-notifications/google.ts`). Messages go on the `updates` channel, which the
app creates as "Lists and places" with high importance so they show as a banner. Migration
`20261213000001_android_push.sql` lets `push_devices` hold Android addresses unchanged (they're case-sensitive)
and gives `register_push_device` a `p_platform` argument that defaults to `ios`, so iPhone builds already out
keep working.

Android 7 to 12 allow notifications without asking, so the app only registers an Android phone after someone
turns on a bell (`refreshDevice` waits for a saved address).

| Step | Who |
|---|---|
| Firebase project, Android app `com.seewhatsinhere.app`, download `google-services.json` to `android/app/` on the Mac | ian (or Claude on the Mac) |
| Firebase > Project settings > Service accounts > Generate new private key; paste the whole .json file's text as Supabase secret `FCM_SERVICE_ACCOUNT` | ian |
| Apply the migration and deploy `send-notifications` (Verify JWT stays off) after the PR merges | Claude (Supabase connector) |

Without `FCM_SERVICE_ACCOUNT` the function still sends to iPhones and skips Android phones.

## Building for Google Play (on the Mac)

Needs Android Studio (it brings Java 21 and the Android SDK). Then:

```
cd ~/whats-in-there && git pull && pnpm install && pnpm cap:sync
cd android
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
./gradlew bundleRelease -PversionCode=N
```

The file to upload is `android/app/build/outputs/bundle/release/app-release.aab`. To try a build on an Android
phone plugged in by USB (developer options on): `./gradlew installDebug`.

## App Links file

After the first upload, Play Console > Test and release > App integrity > App signing shows the **app signing
key certificate SHA-256**. Put it, and the upload key's (`keytool -list -v -keystore upload-key.jks`), in
`public/.well-known/assetlinks.json`:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": { "namespace": "android_app", "package_name": "com.seewhatsinhere.app",
              "sha256_cert_fingerprints": ["AA:BB:…", "CC:DD:…"] }
}]
```

## When it's public

Set `PLAY_STORE_LIVE = true` in `lib/config.ts`, so sticker pages for people without the app show a Google Play
button.
