import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  // Prevent Vite from obscuring Rust errors.
  clearScreen: false,

  server: {
    // Tauri expects a fixed port; fail if that port is not available.
    port: 1420,
    strictPort: true,

    // If TAURI_DEV_HOST is set (mobile dev), bind to that address.
    // Otherwise bind to localhost for desktop dev.
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,

    // Watch for changes in src-tauri as well.
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },

  // Use relative paths in production so Tauri's custom protocol works.
  base: './',
});
