// أكاديمية الماهر — Electron main process (live-shell mode, v1.1).
//
// Ahmed's decision 2026-12-10: instant updates, no file swaps. The desktop
// program is a native window around the LIVE web app, so every deploy to
// Vercel reaches the laptop the next time the program opens (or reloads),
// exactly like the mobile link. Data, accounts and sessions are the same
// Supabase project; the stable https origin keeps the login persisted.
// The trade-off, accepted by Ahmed: the program needs internet to open,
// which it already needed for the data.
const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

// Auto-update (Ahmed's request 2026-12-11): the installed NSIS build checks
// GitHub Releases on launch, downloads a newer shell in the background and
// installs it on quit — so even the program shell and its icon update
// without Ahmed ever swapping files. The web UI already updates instantly
// via the live site; this covers the shell itself. Portable/zip builds and
// dev runs skip it (electron-updater no-ops when not installed via NSIS).
function setupAutoUpdate() {
  if (!app.isPackaged) return
  try {
    const { autoUpdater } = require('electron-updater')
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-downloaded', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        dialog
          .showMessageBox(mainWindow, {
            type: 'info',
            title: APP_NAME,
            message: 'وصل تحديث جديد للبرنامج',
            detail:
              'التحديث اتنزّل وجاهز. هيتثبّت لوحده لما تقفل البرنامج، أو اضغط «تثبيت دلوقتي» والبرنامج هيقفل ويفتح بالنسخة الجديدة.',
            buttons: ['تثبيت دلوقتي', 'بعدين'],
            defaultId: 1,
            cancelId: 1,
          })
          .then(({ response }) => {
            if (response === 0) autoUpdater.quitAndInstall()
          })
          .catch(() => {})
      }
    })
    autoUpdater.on('error', () => {
      /* offline or no release yet — stay silent, retry next launch */
    })
    autoUpdater.checkForUpdates().catch(() => {})
  } catch {
    /* updater unavailable in this build — the live UI still updates */
  }
}

const APP_NAME = 'أكاديمية الماهر'
const APP_URL = 'https://al-maher-academy.vercel.app'
const APP_HOST = new URL(APP_URL).hostname

// --- Window state (size/position/maximized) persisted in userData --------
function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json')
}
function loadWindowState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    return {}
  }
}
function saveWindowState(win) {
  try {
    const bounds = win.getNormalBounds()
    fs.writeFileSync(
      stateFile(),
      JSON.stringify({ ...bounds, maximized: win.isMaximized() }),
    )
  } catch {
    /* non-fatal */
  }
}

let mainWindow = null

function isAppUrl(url) {
  try {
    return new URL(url).hostname === APP_HOST
  } catch {
    return false
  }
}

// Arabic offline page shown when the live site cannot be reached.
const OFFLINE_PAGE =
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>أكاديمية الماهر</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
       background:#faf6ee;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;color:#1c1a15}
  .card{background:#fff;border-radius:28px;padding:40px 44px;text-align:center;
        box-shadow:0 18px 50px rgba(28,26,21,.10);max-width:420px;margin:20px}
  h1{font-size:22px;margin:0 0 10px}
  p{color:#6f6a5e;line-height:1.8;margin:0 0 24px;font-size:15px}
  button{background:#1c1a15;color:#fff;border:0;border-radius:999px;
         padding:12px 34px;font-size:15px;font-weight:700;cursor:pointer}
  button:hover{opacity:.88}
</style></head><body>
<div class="card">
  <h1>مفيش اتصال بالإنترنت</h1>
  <p>البرنامج محتاج إنترنت عشان يفتح السيستم ويجيب البيانات.<br>
     اتأكد من الاتصال واضغط إعادة المحاولة.</p>
  <button onclick="location.href='${APP_URL}'">إعادة المحاولة</button>
</div></body></html>`)

function buildMenu() {
  const template = [
    {
      label: 'ملف',
      submenu: [
        { label: 'إعادة تحميل', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { type: 'separator' },
        { label: 'خروج', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
    {
      label: 'تحرير',
      submenu: [
        { label: 'تراجع', accelerator: 'CmdOrCtrl+Z', role: 'undo' },
        { label: 'إعادة', accelerator: 'CmdOrCtrl+Y', role: 'redo' },
        { type: 'separator' },
        { label: 'قص', accelerator: 'CmdOrCtrl+X', role: 'cut' },
        { label: 'نسخ', accelerator: 'CmdOrCtrl+C', role: 'copy' },
        { label: 'لصق', accelerator: 'CmdOrCtrl+V', role: 'paste' },
        { label: 'تحديد الكل', accelerator: 'CmdOrCtrl+A', role: 'selectAll' },
      ],
    },
    {
      label: 'عرض',
      submenu: [
        { label: 'تكبير', accelerator: 'CmdOrCtrl+=', role: 'zoomIn' },
        { label: 'تصغير', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: 'الحجم الطبيعي', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'ملء الشاشة', accelerator: 'F11', role: 'togglefullscreen' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

async function createWindow() {
  const state = loadWindowState()

  mainWindow = new BrowserWindow({
    width: state.width || 1440,
    height: state.height || 900,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 640,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#faf6ee', // Tokari warm cream, avoids a white flash
    autoHideMenuBar: true, // Alt reveals the minimal Arabic menu
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })
  if (state.maximized) mainWindow.maximize()
  mainWindow.once('ready-to-show', () => mainWindow.show())

  // External links (WhatsApp, maps, anything outside the app origin)
  // open in the system browser, never inside the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url)) {
      shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url) && !url.startsWith('data:')) {
      event.preventDefault()
      shell.openExternal(url)
    }
  })

  // No connection / site unreachable: friendly Arabic retry page instead
  // of Chromium's error screen. Only for main-frame failures.
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, _code, _desc, validatedURL, isMainFrame) => {
      if (isMainFrame && validatedURL.startsWith(APP_URL)) {
        mainWindow.loadURL(OFFLINE_PAGE)
      }
    },
  )

  // Right-click edit menu (Electron has none by default).
  mainWindow.webContents.on('context-menu', (_event, params) => {
    const items = []
    if (params.isEditable) {
      items.push(
        { label: 'قص', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'نسخ', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'لصق', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'تحديد الكل', role: 'selectAll' },
      )
    } else if (params.selectionText) {
      items.push({ label: 'نسخ', role: 'copy' })
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWindow })
  })

  let saveTimer = null
  const queueSave = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => mainWindow && saveWindowState(mainWindow), 400)
  }
  mainWindow.on('resize', queueSave)
  mainWindow.on('move', queueSave)
  mainWindow.on('close', () => saveWindowState(mainWindow))
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  await mainWindow.loadURL(APP_URL).catch(() => {
    /* did-fail-load shows the offline page */
  })

  // Headless smoke test hook (DESKTOP_SMOKE=1): prove the shell loads the
  // live app, print what rendered, then quit. Used from the build VM;
  // never set on Ahmed's laptop.
  if (process.env.DESKTOP_SMOKE) {
    const report = await mainWindow.webContents.executeJavaScript(`(async () => {
      const sleep = (ms) => new Promise(r => setTimeout(r, ms))
      await sleep(3000)
      return {
        href: location.href,
        title: document.title,
        dir: document.documentElement.dir,
        text: document.body.innerText.slice(0, 300),
      }
    })()`)
    console.log('SMOKE_RESULT ' + JSON.stringify(report))
    app.quit()
  }
}

// Single instance: a second double-click focuses the running window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
  app.whenReady().then(() => {
    app.setName(APP_NAME)
    buildMenu()
    setupAutoUpdate()
    // Print via PDF (see preload.cjs): render current page with print CSS
    // to a temp PDF and open it in the default viewer for preview/print.
    ipcMain.handle('almaher:print-to-pdf', async () => {
      if (!mainWindow || mainWindow.isDestroyed()) return false
      try {
        const pdf = await mainWindow.webContents.printToPDF({
          printBackground: true,
          pageSize: 'A4',
        })
        const file = path.join(app.getPath('temp'), `almaher-print-${Date.now()}.pdf`)
        fs.writeFileSync(file, pdf)
        await shell.openPath(file)
        return true
      } catch {
        return false
      }
    })
    createWindow().catch((err) => {
      console.error('Failed to start:', err)
      app.quit()
    })
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
