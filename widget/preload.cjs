// 포스트잇 화면과 Electron 메인 프로세스 사이의 요청을 연결한다.
const { contextBridge, ipcRenderer } = require("electron");

// 포스트잇 화면에서 쓸 수 있는 기능만 노출한다.
contextBridge.exposeInMainWorld("memoApi", {
  getTheme: () => ipcRenderer.invoke("memo:theme-get"),
  onThemeChange: (callback) => {
    ipcRenderer.on("memo:theme-change", (_event, theme) => callback(theme));
  },
  // 계정을 전환하기 전에 열린 메모의 저장이 끝났는지 확인한다.
  onPrepareAccountSwitch: (callback) => {
    ipcRenderer.on("memo:prepare-account-switch", (_event, requestId) => {
      callback(requestId);
    });
  },
  replyAccountSwitch: (requestId, saved) =>
    ipcRenderer.send("memo:account-switch-ready", requestId, saved),
  onCancelAccountSwitch: (callback) => {
    ipcRenderer.on("memo:cancel-account-switch", () => callback());
  },

  //invoke()는 포스트잇 화면에서 Electron 메인 프로세스에 작업을 요청하고, 결과를 기다리는 함수
  move: (dx, dy) => ipcRenderer.send("memo:move", dx, dy), //자유이동
  toggleSize: () => ipcRenderer.send("memo:toggle-size"),
  toggleFold: () => ipcRenderer.invoke("memo:toggle-fold"),
  hide: () => ipcRenderer.invoke("memo:hide"), // 창 숨기기
  load: (memoId) => ipcRenderer.invoke("memo:load", memoId),
  save: (text, memoId, formatting) => ipcRenderer.invoke("memo:save", text, memoId, formatting),
  loadTabs: () => ipcRenderer.invoke("memo:tabs-load"),
  createTab: () => ipcRenderer.invoke("memo:tab-create"),
  // 탭을 창 밖으로 끌어낸 위치를 메인 프로세스에 전달한다.
  detachTab: (memoId, x, y) =>
    ipcRenderer.invoke("memo:tab-detach", memoId, x, y), //메모분리
  setTabDragOutside: (memoId, outside, title, text) =>
    ipcRenderer.send("memo:tab-drag-outside", memoId, outside, title, text),
  endTabDrag: () => ipcRenderer.send("memo:tab-drag-end"),
  onTabDockPreview: (callback) => {
    ipcRenderer.on("memo:tab-dock-preview", (_event, visible) =>
      callback(visible),
    );
  },
  reattachTab: (memoId, x, y) =>
    ipcRenderer.invoke("memo:tab-reattach", memoId, x, y),
  onTabReattached: (callback) => {
    ipcRenderer.on("memo:tab-reattached", (_event, memoId, deleted) =>
      callback(memoId, deleted),
    );
  },
  renameTab: (memoId, title) =>
    ipcRenderer.invoke("memo:tab-rename", memoId, title),
  deleteTab: (memoId) => ipcRenderer.invoke("memo:tab-delete", memoId),
  // 캡처 파일과 문단별 배치 정보는 메모 번호를 기준으로 관리한다.
  saveImage: (bytes, memoId) =>
    ipcRenderer.invoke("memo:image-save", bytes, memoId),
  deleteImage: (memoId, imageId, copyToClipboard = false) =>
    ipcRenderer.invoke("memo:image-delete", memoId, imageId, copyToClipboard),
  loadImages: (memoId) => ipcRenderer.invoke("memo:image-load", memoId),
  loadImageLayout: (memoId) =>
    ipcRenderer.invoke("memo:image-layout-load", memoId),
  saveImageLayout: (memoId, layout) =>
    ipcRenderer.invoke("memo:image-layout-save", memoId, layout), //layout: 이미지 배치위치 배열
  openAiPage: (text, memoId, layout) =>
    ipcRenderer.invoke("memo:open-ai-page", text, memoId, layout), //ai페이지를 Electron에 넘김
  // 웹에서 보낸 글을 메모에 저장한 뒤 성공 여부를 돌려준다.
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
