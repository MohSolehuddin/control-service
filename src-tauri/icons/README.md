Icons for control-service.

Generate app icons by running:

```bash
cd ~/projects/control-service
npm run tauri icon ./app-icon.png
```

Or use `cargo tauri icon` with a 1024x1024 PNG source image.

The command auto-generates all required sizes:
  - 32x32.png
  - 128x128.png
  - 128x128@2x.png
  - icon.icns (macOS)
  - icon.ico (Windows)
  - Android adaptive icon variants (placed in src-tauri/gen/android/)

For now, Tauri will use default placeholder icons during development.
