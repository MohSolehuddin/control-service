// =============================================================================
// control-service — Tauri Build Script
// =============================================================================

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(
                tauri_build::AppManifest::new()
                    .commands(&[
                        "login",
                        "get_profile",
                        "update_profile",
                        "list_web_apps",
                        "add_web_app",
                        "remove_web_app",
                        "update_web_app",
                        "reorder_web_apps",
                        "webview_navigate",
                        "webview_reload",
                        "webview_go_back",
                        "webview_go_forward",
                    ]),
            ),
    )
    .expect("failed to build tauri application");
}
