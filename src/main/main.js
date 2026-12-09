'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, shell, screen, Notification } = require('electron');
const { DataStore } = require('./data');
const { LeagueClient, RiotClient, LiveClient } = require('./lcu');
const { GameService } = require('./game');
const { createMock } = require('./mock');
const { Updater } = require('./updater');
const { MetaComps } = require('./meta');

const MOCK = process.env.TFT_COMPANION_MOCK === '1';
const RENDERER = path.join(__dirname, '..', 'renderer', 'index.html');
const PRELOAD = path.join(__dirname, '..', 'preload.js');

const DEFAULT_SETTINGS = {
  lang: 'vi_vn',
  setNumber: null,
  overlayOpacity: 0.94,
  overlayShortcut: 'CommandOrControl+Shift+Y',
  autoShowOverlay: true,
  overlayBounds: null,
};

let settings = { ...DEFAULT_SETTINGS };
let mainWindow = null;
let overlayWindow = null;
let tray = null;
let game = null;
let dataStore = null;
let dataPromise = null;
let updater = null;
const metaComps = new MetaComps();

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    settings = { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
}

function broadcast(channel, payload) {
  for (const w of [mainWindow, overlayWindow]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}

function loadData(force = false) {
  if (!dataPromise || force) {
    dataPromise = dataStore.load(settings.lang, { force }).catch((err) => {
      dataPromise = null;
      throw err;
    });
  }
  return dataPromise;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'TFT Companion',
    backgroundColor: '#0b1016',
    titleBarStyle: 'hiddenInset',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });
  mainWindow.loadFile(RENDERER, { query: { mode: 'main' } });
  mainWindow.on('closed', () => (mainWindow = null));
}

function showMain() {
  if (!mainWindow) createMainWindow();
  if (overlayWindow && overlayWindow.isVisible()) setOverlayVisible(false);
  mainWindow.show();
  mainWindow.focus();
}

function createOverlayWindow() {
  const area = screen.getPrimaryDisplay().workArea;
  const b = settings.overlayBounds || { width: 400, height: 640, x: area.x + area.width - 420, y: area.y + 60 };
  overlayWindow = new BrowserWindow({
    ...b,
    minWidth: 320,
    minHeight: 360,
    show: false,
    frame: false,
    type: 'panel',
    alwaysOnTop: true,
    resizable: true,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: true,
    backgroundColor: '#0b1016',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: false },
  });
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.setOpacity(settings.overlayOpacity);
  overlayWindow.loadFile(RENDERER, { query: { mode: 'overlay' } });
  const persist = () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    settings.overlayBounds = overlayWindow.getBounds();
    saveSettings();
  };
  overlayWindow.on('moved', persist);
  overlayWindow.on('resized', persist);
  overlayWindow.on('closed', () => (overlayWindow = null));
}

function setOverlayVisible(visible) {
  if (!overlayWindow) createOverlayWindow();
  if (visible) overlayWindow.showInactive();
  else overlayWindow.hide();
  refreshTrayMenu();
}

function toggleOverlay() {
  const show = !(overlayWindow && overlayWindow.isVisible());
  if (show && mainWindow && mainWindow.isVisible()) mainWindow.hide();
  setOverlayVisible(show);
}

function registerShortcut() {
  globalShortcut.unregisterAll();
  try {
    if (settings.overlayShortcut) globalShortcut.register(settings.overlayShortcut, toggleOverlay);
  } catch {
    /* invalid accelerator from settings */
  }
}

function refreshTrayMenu() {
  if (!tray) return;
  const s = game ? game.state : {};
  const status = !s.connected ? 'TFT: chưa kết nối' : s.inGame ? 'Đang trong trận TFT' : s.source === 'riot' ? 'TFT: đã kết nối' : `Client: ${s.phase}`;
  const menu = Menu.buildFromTemplate([
    { label: status, enabled: false },
    { type: 'separator' },
    { label: 'Mở TFT Companion', click: showMain },
    {
      label: overlayWindow && overlayWindow.isVisible() ? 'Ẩn cửa sổ nổi' : 'Hiện cửa sổ nổi',
      accelerator: settings.overlayShortcut,
      click: toggleOverlay,
    },
    { type: 'separator' },
    updater && updater.status.state === 'ready'
      ? { label: `Cài bản ${updater.status.latest} và khởi động lại`, click: () => updater.install() }
      : { label: 'Kiểm tra cập nhật', click: () => updater && updater.check() },
    { label: 'Thoát', role: 'quit' },
  ]);
  // The overlay sits above menus at 'screen-saver' level, so drop it while the tray menu is open.
  menu.on('menu-will-show', () => overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.setAlwaysOnTop(true, 'floating'));
  menu.on('menu-will-close', () => overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.setAlwaysOnTop(true, 'screen-saver'));
  tray.setContextMenu(menu);
}

function createTray() {
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle('TFT');
  tray.setToolTip('TFT Companion');
  refreshTrayMenu();
}

function registerIpc() {
  ipcMain.handle('data:get', async (_, opts = {}) => loadData(!!opts.force));
  ipcMain.handle('game:state', () => game.state);
  ipcMain.handle('game:history', (_, count) => game.history(Math.min(Number(count) || 20, 100)));
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:set', async (_, patch) => {
    const langChanged = patch.lang && patch.lang !== settings.lang;
    settings = { ...settings, ...patch };
    saveSettings();
    if ('overlayOpacity' in patch && overlayWindow) overlayWindow.setOpacity(Number(settings.overlayOpacity));
    if ('overlayShortcut' in patch) registerShortcut();
    if (langChanged) dataPromise = null;
    broadcast('settings:changed', settings);
    refreshTrayMenu();
    return settings;
  });
  ipcMain.handle('window:toggleOverlay', toggleOverlay);
  ipcMain.handle('window:openMain', showMain);
  ipcMain.handle('window:hideSelf', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (w === overlayWindow) setOverlayVisible(false);
    else if (w) w.hide();
  });
  ipcMain.handle('meta:comps', (_, opts = {}) => metaComps.comps(opts));
  ipcMain.handle('meta:comp', (_, id) => metaComps.comp(String(id)));
  ipcMain.handle('meta:pro', () => metaComps.pro());
  ipcMain.handle('meta:early', () => metaComps.early());
  ipcMain.handle('meta:collab', () => metaComps.collab());
  ipcMain.handle('update:status', () => updater.status);
  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:install', () => updater.install());
  ipcMain.handle('shell:open', (_, url) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  });
}

function startGameService() {
  let lcu = new LeagueClient();
  let live = new LiveClient();
  let riot = new RiotClient();
  if (MOCK) {
    const mock = createMock(() => dataStore.data);
    lcu = mock.lcu;
    live = mock.live;
    riot = null;
  }
  game = new GameService({ lcu, live, riot });
  game.on('state', (s) => {
    broadcast('game:state', s);
    refreshTrayMenu();
  });
  let wasInGame = false;
  game.on('state', (s) => {
    if (s.inGame && !wasInGame && settings.autoShowOverlay) setOverlayVisible(true);
    wasInGame = s.inGame;
  });
  game.on('gameEnded', () => setTimeout(() => broadcast('game:historyChanged'), 15000));
  game.start();
}

let notifiedVersion = null;
function notifyUpdate(s) {
  if (s.state !== 'ready' || notifiedVersion === s.latest || !Notification.isSupported()) return;
  notifiedVersion = s.latest;
  const n = new Notification({
    title: `TFT Companion ${s.latest} đã sẵn sàng`,
    body: 'Bấm để khởi động lại và cập nhật.',
  });
  n.on('click', () => updater.install());
  n.show();
}

app.whenReady().then(async () => {
  loadSettings();
  dataStore = new DataStore(app.getPath('userData'));
  if (MOCK) await loadData().catch(() => null);
  updater = new Updater({
    app,
    onStatus: (s) => {
      broadcast('update:status', s);
      if (s.state !== 'downloading') refreshTrayMenu();
      notifyUpdate(s);
    },
  });
  registerIpc();
  createTray();
  createMainWindow();
  createOverlayWindow();
  registerShortcut();
  startGameService();
  if (app.isPackaged) {
    updater.check();
    setInterval(() => updater.check(), 6 * 60 * 60 * 1000);
  }
  app.on('activate', showMain);
});

app.on('window-all-closed', () => {
  /* keep running in the menu bar */
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (game) game.stop();
});
