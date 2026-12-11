// Bridge for printing: Electron's window.print() shows the Windows dialog
// with "This app doesn't support print preview" and no preview at all
// (Ahmed hit this 2026-12-11). The web app calls almaherDesktop.print(),
// the main process renders the page to PDF and opens it in the default
// PDF viewer, where Ahmed sees the preview and prints from there.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('almaherDesktop', {
  print: () => ipcRenderer.invoke('almaher:print-to-pdf'),
})
