//포스트잇 화면과 프로세스(메모 파일을 읽고 씀)를 연결
const { contextBridge, ipcRenderer } = require("electron");

//포스트있 화면에서 메모 읽기와 저장만 요청
contextBridge.exposeInMainWorld("memoApi", {
  move: (dx, dy) => ipcRenderer.send("memo:move", dx, dy),
  toggleSize: () => ipcRenderer.send("memo:toggle-size"),
  toggleFold: () => ipcRenderer.invoke("memo:toggle-fold"),
  hide: () => ipcRenderer.invoke("memo:hide"),
  load: () => ipcRenderer.invoke("memo:load"),
  save: (text) => ipcRenderer.invoke("memo:save", text),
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
