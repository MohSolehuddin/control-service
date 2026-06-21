// =============================================================================
// control-service — Desktop Entry Point
// =============================================================================
//
// Prevents warnings when building for desktop (e.g., during `cargo check` or
// IDE analysis). The real application logic lives in `lib.rs`.
// =============================================================================

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    control_service_lib::run();
}
