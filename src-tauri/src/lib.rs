// =============================================================================
// control-service — Tauri v2 Mobile (Android) Backend
// =============================================================================
//
// Minimal, robust backend. No biometric plugin (common Android crash source).
// Uses tauri-plugin-store for persistent settings.
// =============================================================================

use serde::{Deserialize, Serialize};
use tauri::Manager;
use url::Url;
use uuid::Uuid;
use std::sync::Arc;

// -----------------------------------------------------------------------------
// Data Models
// -----------------------------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WebAppEntry {
    pub id: String,
    pub name: String,
    pub url: String,
    pub icon: String,
    pub order: u32,
}

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
    pub remember_me: bool,
}

#[derive(Debug, Serialize)]
pub struct LoginResponse {
    pub success: bool,
    pub message: String,
    pub token: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct UserProfile {
    pub username: String,
    pub display_name: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileRequest {
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AddWebAppRequest {
    pub name: String,
    pub url: String,
    pub icon: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateWebAppRequest {
    pub name: Option<String>,
    pub url: Option<String>,
    pub icon: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReorderEntry {
    pub id: String,
    pub order: u32,
}

// -----------------------------------------------------------------------------
// Store Helpers (robust — never panics)
// -----------------------------------------------------------------------------

type Store = Arc<tauri_plugin_store::Store<tauri::Wry>>;

fn get_store(app: &tauri::AppHandle) -> Result<Store, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("app data dir: {e}"))?
        .join("control-service-profile.json");

    // Ensure parent directory exists
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("create dir: {e}"))?;
    }

    use tauri_plugin_store::StoreExt;
    app.store(path).map_err(|e| format!("open store: {e}"))
}

fn load_web_apps(store: &Store) -> Vec<WebAppEntry> {
    store
        .get("web_apps")
        .and_then(|v| serde_json::from_value::<Vec<WebAppEntry>>(v.clone()).ok())
        .unwrap_or_default()
}

fn save_web_apps(store: &Store, apps: &[WebAppEntry]) -> Result<(), String> {
    let json = serde_json::to_value(apps).map_err(|e| format!("serialize: {e}"))?;
    store.set("web_apps".to_string(), json);
    store.save().map_err(|e| format!("save: {e}"))?;
    Ok(())
}

fn get_str(store: &Store, key: &str) -> String {
    store.get(key).and_then(|v| v.as_str().map(String::from)).unwrap_or_default()
}

fn set_str(store: &Store, key: &str, val: &str) {
    store.set(key.to_string(), serde_json::Value::String(val.to_string()));
}

// -----------------------------------------------------------------------------
// Auth
// -----------------------------------------------------------------------------

#[tauri::command]
async fn login(app: tauri::AppHandle, request: LoginRequest) -> Result<LoginResponse, String> {
    let store = get_store(&app)?;

    let stored_user = get_str(&store, "master_username");
    let stored_pass = get_str(&store, "master_password");

    match (stored_user.is_empty(), stored_pass.is_empty()) {
        (true, true) => {
            // First-time setup
            set_str(&store, "master_username", &request.username);
            set_str(&store, "master_password", &request.password);
            store.save().map_err(|e| format!("save: {e}"))?;
            Ok(LoginResponse {
                success: true,
                message: "First-time setup complete.".into(),
                token: Some(format!("cs-{}", Uuid::new_v4())),
            })
        }
        (false, false) => {
            if stored_user == request.username && stored_pass == request.password {
                Ok(LoginResponse {
                    success: true,
                    message: "Login successful.".into(),
                    token: Some(format!("cs-{}", Uuid::new_v4())),
                })
            } else {
                Ok(LoginResponse {
                    success: false,
                    message: "Invalid username or password.".into(),
                    token: None,
                })
            }
        }
        _ => {
            // Partial state — reinitialize
            set_str(&store, "master_username", &request.username);
            set_str(&store, "master_password", &request.password);
            store.save().map_err(|e| format!("save: {e}"))?;
            Ok(LoginResponse {
                success: true,
                message: "Credentials re-initialized.".into(),
                token: Some(format!("cs-{}", Uuid::new_v4())),
            })
        }
    }
}

// -----------------------------------------------------------------------------
// Profile
// -----------------------------------------------------------------------------

#[tauri::command]
async fn get_profile(app: tauri::AppHandle) -> Result<UserProfile, String> {
    let store = get_store(&app)?;
    let username = get_str(&store, "master_username");
    let display_name = get_str(&store, "display_name");
    let display_name = if display_name.is_empty() { username.clone() } else { display_name };
    Ok(UserProfile { username, display_name })
}

#[tauri::command]
async fn update_profile(app: tauri::AppHandle, request: UpdateProfileRequest) -> Result<UserProfile, String> {
    let store = get_store(&app)?;
    if let Some(dn) = &request.display_name {
        set_str(&store, "display_name", dn);
    }
    store.save().map_err(|e| format!("save: {e}"))?;

    let username = get_str(&store, "master_username");
    let display_name = get_str(&store, "display_name");
    let display_name = if display_name.is_empty() { username.clone() } else { display_name };
    Ok(UserProfile { username, display_name })
}

// -----------------------------------------------------------------------------
// Web App CRUD
// -----------------------------------------------------------------------------

#[tauri::command]
async fn list_web_apps(app: tauri::AppHandle) -> Result<Vec<WebAppEntry>, String> {
    let store = get_store(&app)?;
    let mut apps = load_web_apps(&store);
    apps.sort_by_key(|a| a.order);
    Ok(apps)
}

#[tauri::command]
async fn add_web_app(app: tauri::AppHandle, request: AddWebAppRequest) -> Result<WebAppEntry, String> {
    let store = get_store(&app)?;
    let mut apps = load_web_apps(&store);
    let next_order = apps.iter().map(|a| a.order).max().unwrap_or(0) + 1;
    let entry = WebAppEntry {
        id: Uuid::new_v4().to_string(),
        name: request.name,
        url: request.url,
        icon: request.icon.unwrap_or_else(|| "default".into()),
        order: next_order,
    };
    apps.push(entry.clone());
    save_web_apps(&store, &apps)?;
    Ok(entry)
}

#[tauri::command]
async fn remove_web_app(app: tauri::AppHandle, id: String) -> Result<bool, String> {
    let store = get_store(&app)?;
    let mut apps = load_web_apps(&store);
    let len_before = apps.len();
    apps.retain(|a| a.id != id);
    if apps.len() == len_before {
        return Ok(false);
    }
    save_web_apps(&store, &apps)?;
    Ok(true)
}

#[tauri::command]
async fn update_web_app(app: tauri::AppHandle, id: String, request: UpdateWebAppRequest) -> Result<Option<WebAppEntry>, String> {
    let store = get_store(&app)?;
    let mut apps = load_web_apps(&store);
    let Some(entry) = apps.iter_mut().find(|a| a.id == id) else {
        return Ok(None);
    };
    if let Some(name) = request.name { entry.name = name; }
    if let Some(url) = request.url { entry.url = url; }
    if let Some(icon) = request.icon { entry.icon = icon; }
    let result = entry.clone();
    save_web_apps(&store, &apps)?;
    Ok(Some(result))
}

#[tauri::command]
async fn reorder_web_apps(app: tauri::AppHandle, entries: Vec<ReorderEntry>) -> Result<Vec<WebAppEntry>, String> {
    let store = get_store(&app)?;
    let mut apps = load_web_apps(&store);
    let order_map: std::collections::HashMap<String, u32> =
        entries.into_iter().map(|e| (e.id, e.order)).collect();
    for a in apps.iter_mut() {
        if let Some(&o) = order_map.get(&a.id) {
            a.order = o;
        }
    }
    apps.sort_by_key(|a| a.order);
    save_web_apps(&store, &apps)?;
    Ok(apps)
}

// -----------------------------------------------------------------------------
// Webview Navigation (for native child webviews)
// -----------------------------------------------------------------------------

#[tauri::command]
async fn webview_navigate(app: tauri::AppHandle, label: String, url: String) -> Result<(), String> {
    let parsed = Url::parse(&url).map_err(|e| format!("Invalid URL: {e}"))?;
    let webview = app.get_webview_window(&label).ok_or_else(|| format!("Webview '{label}' not found"))?;
    webview.navigate(parsed).map_err(|e| format!("Navigate failed: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn webview_reload(app: tauri::AppHandle, label: String) -> Result<(), String> {
    let webview = app.get_webview_window(&label).ok_or_else(|| format!("Webview '{label}' not found"))?;
    webview.eval("window.location.reload()").map_err(|e| format!("Reload failed: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn webview_go_back(app: tauri::AppHandle, label: String) -> Result<(), String> {
    let webview = app.get_webview_window(&label).ok_or_else(|| format!("Webview '{label}' not found"))?;
    webview.eval("window.history.back()").map_err(|e| format!("Go back failed: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn webview_go_forward(app: tauri::AppHandle, label: String) -> Result<(), String> {
    let webview = app.get_webview_window(&label).ok_or_else(|| format!("Webview '{label}' not found"))?;
    webview.eval("window.history.forward()").map_err(|e| format!("Go forward failed: {e}"))?;
    Ok(())
}

// -----------------------------------------------------------------------------
// Entry Point
// -----------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            login,
            get_profile,
            update_profile,
            list_web_apps,
            add_web_app,
            remove_web_app,
            update_web_app,
            reorder_web_apps,
            webview_navigate,
            webview_reload,
            webview_go_back,
            webview_go_forward,
        ])
        .run(tauri::generate_context!())
        .expect("error while running control-service");
}
