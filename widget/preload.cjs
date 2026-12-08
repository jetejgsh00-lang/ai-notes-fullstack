//포스트잇 화면과 프로세스(메모 파일을 읽고 씀)를 연결
const { contextBridge, ipcRenderer } = require("electron");

//포스트있 화면에서 메모 읽기와 저장만 요청
contextBridge.exposeInMainWorld("memoApi", {
  //invoke()는 포스트잇 화면에서 Electron 메인 프로세스에 작업을 요청하고, 결과를 기다리는 함수
  move: (dx, dy) => ipcRenderer.send("memo:move", dx, dy), //자유이동
  toggleSize: () => ipcRenderer.send("memo:toggle-size"),
  toggleFold: () => ipcRenderer.invoke("memo:toggle-fold"),
  hide: () => ipcRenderer.invoke("memo:hide"), //접기
  load: (memoId) => ipcRenderer.invoke("memo:load", memoId),
  save: (text, memoId) => ipcRenderer.invoke("memo:save", text, memoId),
  loadTabs: () => ipcRenderer.invoke("memo:tabs-load"),
  createTab: () => ipcRenderer.invoke("memo:tab-create"),
  detachTab: (memoId, x, y) =>
    ipcRenderer.invoke("memo:tab-detach", memoId, x, y), //메모분리
  setTabDragOutside: (memoId, outside, title, text) =>
    ipcRenderer.send("memo:tab-drag-outside", memoId, outside, title, text),
  endTabDrag: () => ipcRenderer.send("memo:tab-drag-end"),
  onTabDockPreview: (callback) => {
    ipcRenderer.on("memo:tab-dock-preview", (_event, visible) => callback(visible));
  },
  reattachTab: (memoId, x, y) => ipcRenderer.invoke("memo:tab-reattach", memoId, x, y),
  onTabReattached: (callback) => {
    ipcRenderer.on("memo:tab-reattached", (_event, memoId, deleted) => callback(memoId, deleted));
  },
  renameTab: (memoId, title) =>
    ipcRenderer.invoke("memo:tab-rename", memoId, title),
  deleteTab: (memoId) => ipcRenderer.invoke("memo:tab-delete", memoId),
  saveImage: (bytes, memoId) =>
    ipcRenderer.invoke("memo:image-save", bytes, memoId),
  loadImages: (memoId) => ipcRenderer.invoke("memo:image-load", memoId),
  openAiPage: (text, memoId) =>
    ipcRenderer.invoke("memo:open-ai-page", text, memoId), //ai페이지를 Electron에 넘김
  onAppend: (callback) => {
    ipcRenderer.on("memo:append", async (_event, id, text) => {
      let saved = false;
      try {
        await callback(text);
        saved = true;
      } finally {
        await ipcRenderer.invoke("memo:append-result", id, saved);
      }
    });
  },
});
