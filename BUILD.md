# control-service — Build & Run Guide

Step-by-step instructions to initialize, build, and run the **control-service** Tauri v2 Android application.

---

## Prerequisites

### 1. System Requirements

| Tool | Minimum Version | Check Command |
|------|----------------|---------------|
| Rust | 1.77.2+ | `rustc --version` |
| Node.js | 18+ | `node --version` |
| npm | 9+ | `npm --version` |
| Android Studio | Hedgehog (2023.1.1)+ | Open Android Studio → About |
| Java (JDK) | 17 | `java --version` |

### 2. Install Rust (if not already installed)

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# Restart your shell, then add Android targets:
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

### 3. Install Android Studio & SDK

1. Download Android Studio from https://developer.android.com/studio
2. During setup, install:
   - **Android SDK Platform 34** (matching `targetSdkVersion` in `tauri.conf.json`)
   - **Android SDK Platform 28** (matching `minSdkVersion`)
   - **Android SDK Build-Tools 34.0.0**
   - **NDK (Side by side)** — required for Rust cross-compilation
   - **Android SDK Command-line Tools (latest)**
3. Set environment variables:

```bash
export ANDROID_HOME="$HOME/Android/Sdk"
export NDK_HOME="$ANDROID_HOME/ndk/$(ls -1 $ANDROID_HOME/ndk | sort -V | tail -1)"
export JAVA_HOME="/path/to/your/jdk-17"   # e.g. /usr/lib/jvm/java-17-openjdk-amd64
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
```

Add these to your `~/.bashrc` or `~/.zshrc` for persistence.

### 4. Install Tauri CLI

```bash
cargo install tauri-cli --version "^2"
```

Verify:
```bash
cargo tauri --version
# Should print: tauri-cli 2.x.x
```

### 5. Install Node.js Dependencies

```bash
cd ~/projects/control-service
npm install
```

---

## Project Structure

```
control-service/
├── .gitignore
├── index.html                  # Entry point (Login + dynamic Dashboard)
├── package.json                # Node.js dependencies & scripts
├── vite.config.js              # Vite dev server config (Tauri-aware)
├── BUILD.md                    # This file
├── src/
│   ├── app.js                  # Dynamic dashboard logic (login, CRUD web apps, webviews)
│   └── styles/
│       └── main.css            # Dark-theme mobile-first stylesheet (modal, context menu)
└── src-tauri/
    ├── Cargo.toml              # Rust dependencies (Tauri + plugins + uuid)
    ├── build.rs                # Tauri build script with command manifest
    ├── tauri.conf.json         # Tauri configuration (app metadata, window, CSP, bundle)
    ├── capabilities/
    │   └── main.json           # Permission grants (biometric, keystore, store, opener)
    ├── icons/
    │   └── README.md           # Icon generation instructions
    └── src/
        ├── lib.rs              # Rust backend: 9 commands + plugin registration
        └── main.rs             # Desktop entry point
```

## Architecture

**Dynamic web-app dashboard.** Users can add, remove, edit, and reorder self-hosted web applications at runtime — no hardcoded services. Each web app gets its own tab with an embedded iframe webview.

### Rust Backend (9 commands)

| Command | Purpose |
|---------|---------|
| `login` | Authenticate with username/password. First run = setup. |
| `get_profile` | Read user profile (display name, biometric toggle). |
| `update_profile` | Update display name or biometric preference. |
| `list_web_apps` | List all web apps, sorted by order. |
| `add_web_app` | Add a new web app (name, URL, icon). Auto-assigns order. |
| `remove_web_app` | Delete a web app by ID. |
| `update_web_app` | Edit name, URL, or icon of an existing web app. |
| `reorder_web_apps` | Reorder web apps by providing `{id, order}` pairs. |
| `check_biometric_availability` | Check if biometric plugin is registered. |

### Frontend (Vanilla JS)

- **Login screen** — username/password + biometric unlock
- **Dynamic nav bar** — Home tab + one tab per web app + Add button. Scrollable horizontal.
- **Context menu** — long-press (mobile) or right-click (desktop) on any web app tab to Edit or Delete
- **Modal** — add/edit web app form with icon picker (9 icon choices: notes, chat, tasks, code, dashboard, settings, files, database, default)
- **Webview panels** — each web app gets an iframe with back/forward/reload toolbar
- **Profile panel** — display name, biometric toggle, logout

---

## Step 1: Initialize Android Project

Tauri v2 uses `cargo-mobile2` under the hood to generate Android Studio project files.

```bash
cd ~/projects/control-service

# Initialize the Android project (generates src-tauri/gen/android/)
npm run tauri:android:init
# OR: cargo tauri android init
```

This command:
- Generates `src-tauri/gen/android/` with Gradle build files
- Creates `app/src/main/java/...` with the Tauri Android activity
- Sets up the NDK cross-compilation toolchain

**What to expect:**
- First run downloads NDK components (~5-10 minutes)
- You'll be prompted for:
  - **Application name**: `Control Service` (default from `tauri.conf.json`)
  - **Package name / Bundle ID**: `com.solehuddin.control-service`
  - **Min SDK version**: 28 (matches `tauri.conf.json`)

---

## Step 2: Verify Android SDK Setup

```bash
# Check that Android SDK is properly detected
cargo tauri android init --help

# List available Android targets
rustup target list | grep android
# Should show: aarch64-linux-android (installed)
#              armv7-linux-androideabi (installed)
#              i686-linux-android (installed)
#              x86_64-linux-android (installed)
```

If targets are missing:
```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

---

## Step 3: Development (Hot-Reload on Device/Emulator)

### 3a. Start an Android Emulator

Open Android Studio → **Device Manager** → create a device with:
- **System Image**: API 34 (Tiramisu) or API 28+ (Pie)
- **Architecture**: x86_64 (for emulator) or arm64-v8a (for physical device)

Or from command line:
```bash
# List available AVDs
$ANDROID_HOME/emulator/emulator -list-avds

# Launch one
$ANDROID_HOME/emulator/emulator -avd <avd_name> &
```

### 3b. Connect a Physical Device

1. Enable **Developer Options** (tap Build Number 7 times in Settings → About)
2. Enable **USB Debugging** in Developer Options
3. Connect via USB and accept the RSA key prompt
4. Verify:
```bash
adb devices
# Should show: <device_id>    device
```

### 3c. Run Development Server

```bash
npm run tauri:android:dev
# OR: cargo tauri android dev
```

This will:
1. Start the Vite dev server on `http://localhost:1420`
2. Compile the Rust code for the Android target
3. Build the Android APK
4. Install and launch on the connected device/emulator

**Hot reload:** Changes to `src/app.js`, `src/styles/main.css`, or `index.html` are reflected instantly. Rust changes require a rebuild (stop and re-run `tauri android dev`).

### 3d. Open Web Inspector (Debugging)

For Android Emulator or physical device:
1. Open Chrome on your desktop
2. Navigate to `chrome://inspect`
3. Your device/emulator appears under "Remote devices"
4. Click **inspect** to open Chrome DevTools for the WebView

---

## Step 4: Production Build (APK)

```bash
npm run tauri:android:build
# OR: cargo tauri android build
```

This produces:
- **Debug APK**: `src-tauri/gen/android/app/build/outputs/apk/debug/app-debug.apk`
- **Release APK** (if signing keys configured): `src-tauri/gen/android/app/build/outputs/apk/release/app-release.apk`

### Signing for Release

To build a release APK, you need a keystore:

```bash
# Generate a keystore
keytool -genkey -v -keystore ~/control-service.keystore \
  -alias control-service -keyalg RSA -keysize 2048 -validity 10000

# Configure signing in src-tauri/gen/android/app/build.gradle.kts
# (or set environment variables):
export TAURI_ANDROID_KEYSTORE_PATH="$HOME/control-service.keystore"
export TAURI_ANDROID_KEYSTORE_PASSWORD="<your-password>"
export TAURI_ANDROID_KEYSTORE_ALIAS="control-service"
export TAURI_ANDROID_KEYSTORE_ALIAS_PASSWORD="<your-password>"
```

Then build:
```bash
cargo tauri android build --release
```

---

## Step 5: Install on Device

### Via ADB (debug build)

```bash
adb install src-tauri/gen/android/app/build/outputs/apk/debug/app-debug.apk
```

### Via direct file transfer (release build)

Copy the APK to your device and open it to install.

---

## Configuration Reference

### Managing Web Apps

Web apps are managed entirely at runtime — no hardcoded services. From the dashboard:

- **Add**: Tap the **+ Add** button in the nav bar → fill in name, URL, and pick an icon → Save
- **Edit**: Long-press (mobile) or right-click (desktop) any web app tab → **Edit**
- **Delete**: Long-press / right-click → **Delete**
- **Reorder**: Coming soon via drag-and-drop (currently manual via `reorder_web_apps` command)

All web apps are persisted in the Tauri Store plugin (`control-service-profile.json` in the app data directory).

### Android Permissions

The following permissions are declared automatically by the Tauri plugins:

| Permission | Source | Purpose |
|-----------|--------|---------|
| `USE_BIOMETRIC` | `tauri-plugin-biometric` | Fingerprint / face authentication |
| `INTERNET` | Tauri core | Webview network access |
| `ACCESS_NETWORK_STATE` | Tauri core | Network connectivity checks |

No manual `AndroidManifest.xml` edits are needed — the plugins declare their own permissions.

### Content Security Policy (CSP)

The CSP in `tauri.conf.json` allows:
- `default-src 'self'` — only bundled assets by default
- `connect-src 'self' http://localhost:* https://*` — API calls to localhost and HTTPS endpoints
- `frame-src 'self' http://localhost:* https://*` — iframes to Trilium and OpenUI URLs
- `script-src 'self' 'unsafe-inline'` — needed for dynamic imports of Tauri plugin JS bindings

If your Trilium or OpenUI instances are on HTTPS, they will work out of the box. For HTTP (localhost), the CSP explicitly allows it.

---

## Troubleshooting

### "Android SDK not found"

```bash
# Verify ANDROID_HOME
echo $ANDROID_HOME
ls $ANDROID_HOME/platforms/

# If missing, set it explicitly:
export ANDROID_HOME="$HOME/Android/Sdk"
```

### "NDK not found"

```bash
# Install NDK via Android Studio:
# Tools → SDK Manager → SDK Tools → check "NDK (Side by side)" → Apply

# Or via command line:
$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager "ndk;27.0.12077973"
```

### "Rust compilation fails for Android target"

```bash
# Ensure Android targets are installed:
rustup target list | grep android

# If linker errors, install Android NDK linker:
# The NDK provides the linker; ensure NDK_HOME is set correctly.
export NDK_HOME="$ANDROID_HOME/ndk/27.0.12077973"
```

### "Biometric plugin not working"

1. Ensure the device has biometric hardware (fingerprint sensor or face unlock)
2. Ensure biometrics are **enrolled** in the device Settings (at least one fingerprint/face registered)
3. The `checkStatus()` call in `app.js` will log the status to the console — inspect via `chrome://inspect`

### "Webview shows blank page"

1. Check that the URL is reachable from the device (use `adb shell` and `curl` to test)
2. For localhost URLs, ensure the service is bound to `0.0.0.0` (not `127.0.0.1`) so the Android emulator can reach it
3. For physical devices, use the machine's LAN IP (e.g., `http://192.168.1.100:8081`) instead of `localhost`

### "Vite dev server not accessible from device"

The `vite.config.js` already handles `TAURI_DEV_HOST`. If the device can't reach the dev server:
```bash
# Check your LAN IP
ip addr show | grep 'inet '

# The Tauri CLI sets TAURI_DEV_HOST automatically for mobile dev.
# If it doesn't work, set it manually:
export TAURI_DEV_HOST="192.168.1.100"
npm run tauri:android:dev
```

---

## Development Workflow Summary

```bash
# 1. One-time setup
cd ~/projects/control-service
npm install
npm run tauri:android:init

# 2. Daily development
npm run tauri:android:dev

# 3. Production build
npm run tauri:android:build

# 4. Install on device
adb install src-tauri/gen/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Upgrading Dependencies

```bash
# Rust dependencies
cd src-tauri
cargo update

# Node.js dependencies
cd ..
npm update

# Tauri CLI
cargo install tauri-cli --version "^2" --force
```

---

## License

MIT — see the Tauri project and plugin licenses for third-party components.
