// =============================================================================
// control-service — Dynamic Dashboard Application Logic
// =============================================================================
//
// v2 — Native Tauri Multi-Webview for web app tabs.
// Replaces iframes with Tauri child webviews to bypass X-Frame-Options
// and provide proper mobile viewport sizing.
// =============================================================================

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const NAV_HEIGHT = 56;       // must match --nav-height in main.css
const TOOLBAR_HEIGHT = 40;   // must match --toolbar-height in main.css
const CONTENT_Y = NAV_HEIGHT + TOOLBAR_HEIGHT;
const CONTENT_H = () => window.innerHeight - CONTENT_Y;

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);

const screenLogin = $('#screen-login');
const screenDashboard = $('#screen-dashboard');

const loginForm = $('#login-form');
const btnLogin = $('#btn-login');
const loginError = $('#login-error');
const usernameInput = $('#username');
const passwordInput = $('#password');
const rememberMeCheck = $('#remember-me');

const navBar = $('#nav-bar');
const tabContent = $('#tab-content');

const modalOverlay = $('#modal-webapp');
const modalTitle = $('#modal-title');
const modalForm = $('#modal-form');
const modalName = $('#modal-name');
const modalUrl = $('#modal-url');
const modalId = $('#modal-id');
const modalIcon = $('#modal-icon');
const iconPicker = $('#icon-picker');
const btnModalCancel = $('#btn-modal-cancel');
const btnModalSave = $('#btn-modal-save');

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentProfile = null;
let webApps = [];
let sessionToken = null;
let activeTab = 'profile';

// ---------------------------------------------------------------------------
// Tauri Multi-Webview Manager
// ---------------------------------------------------------------------------
// Manages native child webviews (one per web app tab).
// On mobile these bypass X-Frame-Options entirely.
// ---------------------------------------------------------------------------
const WebviewManager = {
  _views: {},       // { 'app-id': Webview }

  /** Create + position a native webview for the given app */
  async create(appId, url) {
    // Return cached if alive
    if (this._views[appId]) {
      try { await this._views[appId].show(); } catch { /* stale */ }
      return this._views[appId];
    }

    const { Webview } = await import('@tauri-apps/api/webview');
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const label = `webapp-${appId}`;
    const win = getCurrentWindow();

    // Safety: if a webview with same label exists from a previous session, close it
    try {
      const existing = await Webview.getByLabel(label);
      if (existing) {
        await existing.close();
      }
    } catch { /* none alive */ }

    try {
      const wv = new Webview(win, label, {
        url,
        x: 0,
        y: CONTENT_Y,
        width: Math.floor(window.innerWidth),
        height: Math.floor(CONTENT_H()),
      });
      this._views[appId] = wv;
      return wv;
    } catch (err) {
      console.error('Failed to create webview:', label, err);
      return null;
    }
  },

  /** Show an existing webview */
  async show(appId) {
    const wv = this._views[appId];
    if (!wv) return false;
    try { await wv.show(); return true; } catch { return false; }
  },

  /** Hide all child webviews (keeps them alive for fast switching) */
  async hideAll() {
    const ids = Object.keys(this._views);
    for (const id of ids) {
      try { await this._views[id].hide(); } catch { /* stale */ }
    }
  },

  /** Close + destroy all webviews (on logout) */
  async destroyAll() {
    const ids = Object.keys(this._views);
    for (const id of ids) {
      try { await this._views[id].close(); } catch { /* stale */ }
    }
    this._views = {};
  },

  /** Navigate a webview back */
  async goBack(appId) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('webview_go_back', { label: `webapp-${appId}` });
    } catch {}
  },

  /** Navigate a webview forward */
  async goForward(appId) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('webview_go_forward', { label: `webapp-${appId}` });
    } catch {}
  },

  /** Reload a webview */
  async reload(appId) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('webview_reload', { label: `webapp-${appId}` });
    } catch {}
  },

  /** Reposition all webviews (call on orientation change / resize) */
  async repositionAll() {
    const w = window.innerWidth;
    const h = CONTENT_H();
    const ids = Object.keys(this._views);
    for (const id of ids) {
      try {
        await this._views[id].setSize({ width: w, height: h });
        await this._views[id].setPosition({ x: 0, y: CONTENT_Y });
      } catch { /* stale */ }
    }
  },
};

// --- Auto-reposition on resize (orientation change) ---
window.addEventListener('resize', () => {
  WebviewManager.repositionAll();
});

// ---------------------------------------------------------------------------
// Icon Catalog
// ---------------------------------------------------------------------------
const ICON_CATALOG = {
  notes:      { label: 'Notes',     svg: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>' },
  chat:       { label: 'Chat',      svg: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>' },
  tasks:      { label: 'Tasks',     svg: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
  code:       { label: 'Code',      svg: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>' },
  dashboard:  { label: 'Dashboard', svg: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>' },
  settings:   { label: 'Settings',  svg: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>' },
  files:      { label: 'Files',     svg: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>' },
  database:   { label: 'Database',  svg: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>' },
  default:    { label: 'App',       svg: '<rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><line x1="8" y1="2" x2="8" y2="22"/><line x1="16" y1="2" x2="16" y2="22"/><line x1="2" y1="8" x2="22" y2="8"/><line x1="2" y1="16" x2="22" y2="16"/>' },
};

function iconSvg(key) {
  const entry = ICON_CATALOG[key] || ICON_CATALOG.default;
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${entry.svg}</svg>`;
}

// ---------------------------------------------------------------------------
// LOGIN: Username + Password
// ---------------------------------------------------------------------------
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  const rememberMe = rememberMeCheck.checked;

  if (!username || !password) {
    showLoginError('Please enter both username and password.');
    return;
  }

  btnLogin.disabled = true;
  btnLogin.textContent = 'Signing in…';
  loginError.classList.add('hidden');

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const response = await invoke('login', {
      request: { username, password, remember_me: rememberMe },
    });

    if (response.success) {
      sessionToken = response.token;
      await loadDashboard();
      showScreen('dashboard');
    } else {
      showLoginError(response.message);
    }
  } catch (err) {
    showLoginError(`Login failed: ${err.message || err}`);
  } finally {
    btnLogin.disabled = false;
    btnLogin.textContent = 'Sign In';
  }
});

// ---------------------------------------------------------------------------
// Load Dashboard (profile + web apps)
// ---------------------------------------------------------------------------
async function loadDashboard() {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    currentProfile = await invoke('get_profile');
    webApps = await invoke('list_web_apps');
  } catch (err) {
    console.error('Failed to load dashboard:', err);
    currentProfile = { username: 'unknown', display_name: 'User' };
    webApps = [];
  }

  renderNavBar();
  renderTabPanels();
  switchTab('profile');
}

// ---------------------------------------------------------------------------
// Render Navigation Bar
// ---------------------------------------------------------------------------
function renderNavBar() {
  navBar.innerHTML = '';

  const homeTab = createNavTab('profile', 'Home',
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    true);
  navBar.appendChild(homeTab);

  webApps.forEach((app) => {
    const tab = createNavTab(app.id, app.name, iconSvg(app.icon), false);
    navBar.appendChild(tab);
  });

  const addBtn = document.createElement('button');
  addBtn.className = 'nav-tab nav-tab-add';
  addBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>Add</span>';
  addBtn.addEventListener('click', () => openModal(null));
  navBar.appendChild(addBtn);
}

function createNavTab(id, label, iconHtml, isActive) {
  const btn = document.createElement('button');
  btn.className = 'nav-tab' + (isActive ? ' active' : '');
  btn.dataset.tab = id;
  btn.innerHTML = `${iconHtml}<span>${label}</span>`;
  btn.addEventListener('click', () => switchTab(id));

  if (id !== 'profile') {
    let longPressTimer;
    btn.addEventListener('touchstart', () => {
      longPressTimer = setTimeout(() => showTabContextMenu(id, btn), 600);
    });
    btn.addEventListener('touchend', () => clearTimeout(longPressTimer));
    btn.addEventListener('touchmove', () => clearTimeout(longPressTimer));
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showTabContextMenu(id, btn);
    });
  }

  return btn;
}

// ---------------------------------------------------------------------------
// Tab Context Menu (Edit / Delete)
// ---------------------------------------------------------------------------
function showTabContextMenu(appId, anchorEl) {
  const app = webApps.find((a) => a.id === appId);
  if (!app) return;

  document.querySelectorAll('.context-menu').forEach((m) => m.remove());

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.innerHTML = `
    <button class="context-item" data-action="edit">✏️ Edit "${app.name}"</button>
    <button class="context-item context-item-danger" data-action="delete">🗑️ Delete "${app.name}"</button>
  `;

  const rect = anchorEl.getBoundingClientRect();
  menu.style.top = `${rect.bottom + 4}px`;
  menu.style.left = `${Math.min(rect.left, window.innerWidth - 180)}px`;

  menu.querySelector('[data-action="edit"]').addEventListener('click', () => {
    menu.remove();
    openModal(app);
  });
  menu.querySelector('[data-action="delete"]').addEventListener('click', async () => {
    menu.remove();
    if (confirm(`Delete "${app.name}"?`)) {
      await deleteWebApp(app.id);
    }
  });

  document.body.appendChild(menu);
  setTimeout(() => {
    document.addEventListener('click', () => menu.remove(), { once: true });
  }, 0);
}

// ---------------------------------------------------------------------------
// Render Tab Panels
// ---------------------------------------------------------------------------
function renderTabPanels() {
  tabContent.innerHTML = '';

  const profilePanel = createProfilePanel();
  profilePanel.classList.add('active');
  tabContent.appendChild(profilePanel);

  webApps.forEach((app) => {
    const panel = createWebviewPanel(app);
    tabContent.appendChild(panel);
  });
}

function createProfilePanel() {
  const panel = document.createElement('div');
  panel.id = 'panel-profile';
  panel.className = 'tab-panel active';
  panel.innerHTML = `
    <div class="profile-card">
      <div class="avatar">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
        </svg>
      </div>
      <h2 id="profile-display-name">${escHtml(currentProfile.display_name || currentProfile.username)}</h2>
      <p id="profile-username" class="muted">@${escHtml(currentProfile.username)}</p>
    </div>

    <div class="settings-section">
      <h3>Display Name</h3>
      <div class="input-group">
        <input type="text" id="cfg-display-name" value="${escHtml(currentProfile.display_name || '')}" placeholder="Your name" />
      </div>
    </div>

    <button id="btn-save-profile" class="btn btn-primary">Save Settings</button>
    <p id="profile-save-msg" class="success-msg hidden">Settings saved ✓</p>

    <button id="btn-logout" class="btn btn-outline btn-logout">Sign Out</button>
  `;

  setTimeout(() => {
    $('#btn-save-profile')?.addEventListener('click', saveProfile);
    $('#btn-logout')?.addEventListener('click', logout);
  }, 0);

  return panel;
}

function createWebviewPanel(app) {
  const panel = document.createElement('div');
  panel.id = `panel-${app.id}`;
  panel.className = 'tab-panel';
  panel.innerHTML = `
    <div class="webview-toolbar">
      <button class="btn-icon btn-wv-back" data-app="${app.id}" title="Back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <button class="btn-icon btn-wv-forward" data-app="${app.id}" title="Forward">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <button class="btn-icon btn-wv-reload" data-app="${app.id}" title="Reload">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
      </button>
      <span class="webview-url">${escHtml(app.url)}</span>
    </div>
    <div id="webview-container-${app.id}" class="webview-container">
      <p class="webview-loading">Loading ${escHtml(app.name)}…</p>
    </div>
  `;

  setTimeout(() => {
    panel.querySelector('.btn-wv-back')?.addEventListener('click', () => {
      WebviewManager.goBack(app.id);
    });
    panel.querySelector('.btn-wv-forward')?.addEventListener('click', () => {
      WebviewManager.goForward(app.id);
    });
    panel.querySelector('.btn-wv-reload')?.addEventListener('click', () => {
      WebviewManager.reload(app.id);
    });
  }, 0);

  return panel;
}

// ---------------------------------------------------------------------------
// Tab Switching
// ---------------------------------------------------------------------------
function switchTab(tabId) {
  activeTab = tabId;

  navBar.querySelectorAll('.nav-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === tabId);
  });

  // Show/hide panels
  tabContent.querySelectorAll('.tab-panel').forEach((p) => {
    const isProfile = p.id === 'panel-profile' && tabId === 'profile';
    const isWebview = p.id === `panel-${tabId}`;
    p.classList.toggle('active', isProfile || isWebview);
  });

  // Manage native webview lifecycle
  if (tabId === 'profile') {
    // Hide all webviews when on profile
    WebviewManager.hideAll();
  } else {
    // Show/hide webview for the selected app
    const app = webApps.find((a) => a.id === tabId);
    if (app) {
      // Hide all others first
      WebviewManager.hideAll();
      // Create (or show cached) webview for this app
      WebviewManager.create(app.id, app.url);
    }
  }
}

// ---------------------------------------------------------------------------
// Profile: Save
// ---------------------------------------------------------------------------
async function saveProfile() {
  const btn = $('#btn-save-profile');
  const msg = $('#profile-save-msg');
  if (!btn) return;

  btn.disabled = true;
  msg?.classList.add('hidden');

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const displayName = $('#cfg-display-name')?.value.trim() || null;

    currentProfile = await invoke('update_profile', {
      request: { display_name: displayName },
    });

    const dnEl = $('#profile-display-name');
    const unEl = $('#profile-username');
    if (dnEl) dnEl.textContent = currentProfile.display_name || currentProfile.username;
    if (unEl) unEl.textContent = `@${currentProfile.username}`;

    msg?.classList.remove('hidden');
    setTimeout(() => msg?.classList.add('hidden'), 2500);
  } catch (err) {
    alert(`Failed to save settings: ${err.message || err}`);
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Logout
// ---------------------------------------------------------------------------
async function logout() {
  // Destroy all native webviews
  await WebviewManager.destroyAll();

  sessionToken = null;
  currentProfile = null;
  webApps = [];

  navBar.innerHTML = '';
  tabContent.innerHTML = '';

  usernameInput.value = '';
  passwordInput.value = '';
  rememberMeCheck.checked = false;

  showScreen('login');
}

// ---------------------------------------------------------------------------
// Modal: Add / Edit Web App
// ---------------------------------------------------------------------------
function openModal(existingApp) {
  if (existingApp) {
    modalTitle.textContent = 'Edit Web App';
    modalName.value = existingApp.name;
    modalUrl.value = existingApp.url;
    modalId.value = existingApp.id;
    modalIcon.value = existingApp.icon;
  } else {
    modalTitle.textContent = 'Add Web App';
    modalName.value = '';
    modalUrl.value = '';
    modalId.value = '';
    modalIcon.value = 'default';
  }

  renderIconPicker();
  highlightSelectedIcon(modalIcon.value);
  modalOverlay.classList.remove('hidden');
  modalName.focus();
}

function closeModal() {
  modalOverlay.classList.add('hidden');
}

btnModalCancel.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

function renderIconPicker() {
  iconPicker.innerHTML = '';
  Object.entries(ICON_CATALOG).forEach(([key, entry]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-option';
    btn.dataset.icon = key;
    btn.title = entry.label;
    btn.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${entry.svg}</svg>`;
    btn.addEventListener('click', () => {
      modalIcon.value = key;
      highlightSelectedIcon(key);
    });
    iconPicker.appendChild(btn);
  });
}

function highlightSelectedIcon(key) {
  iconPicker.querySelectorAll('.icon-option').forEach((b) => {
    b.classList.toggle('selected', b.dataset.icon === key);
  });
}

modalForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  btnModalSave.disabled = true;
  btnModalSave.textContent = 'Saving…';

  const name = modalName.value.trim();
  const url = modalUrl.value.trim();
  const icon = modalIcon.value;
  const id = modalId.value;

  if (!name || !url) {
    alert('Name and URL are required.');
    btnModalSave.disabled = false;
    btnModalSave.textContent = 'Save';
    return;
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');

    if (id) {
      const updated = await invoke('update_web_app', {
        id,
        request: { name, url, icon },
      });
      if (updated) {
        const idx = webApps.findIndex((a) => a.id === id);
        if (idx !== -1) webApps[idx] = updated;
      }
    } else {
      const created = await invoke('add_web_app', {
        request: { name, url, icon },
      });
      webApps.push(created);
    }

    // Destroy all cached native webviews so they recreate with fresh URLs
    await WebviewManager.destroyAll();
    renderNavBar();
    renderTabPanels();
    switchTab(id || webApps[webApps.length - 1]?.id || 'profile');
    closeModal();
  } catch (err) {
    alert(`Failed to save web app: ${err.message || err}`);
  } finally {
    btnModalSave.disabled = false;
    btnModalSave.textContent = 'Save';
  }
});

// ---------------------------------------------------------------------------
// Delete Web App
// ---------------------------------------------------------------------------
async function deleteWebApp(id) {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const removed = await invoke('remove_web_app', { id });
    if (removed) {
      // Destroy native webview for this app
      await WebviewManager.destroyAll();  // clean slate
      webApps = webApps.filter((a) => a.id !== id);
      renderNavBar();
      renderTabPanels();
      switchTab('profile');
    }
  } catch (err) {
    alert(`Failed to delete: ${err.message || err}`);
  }
}

// ---------------------------------------------------------------------------
// Screen Switching
// ---------------------------------------------------------------------------
function showScreen(name) {
  screenLogin.classList.toggle('active', name === 'login');
  screenDashboard.classList.toggle('active', name === 'dashboard');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function showLoginError(msg) {
  loginError.textContent = msg;
  loginError.classList.remove('hidden');
}

function escHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
