//숨겨진 아이콘설정 : Tray

//포스트잇 ----------------------------------------------------
const { app, BrowserWindow, ipcMain, screen, Tray, Menu } = require("electron");
//	Electron에서 app과 BrowserWindow를 가져와.
// app은 앱 시작·종료를,
// BrowserWindow는 창 생성을 담당
const fs = require("node:fs/promises");

const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { startMemoBridge } = require("./memo-bridge.cjs");
//	파일 경로를 조합할 때 쓰는 Node.js 기능

const openMemoUrl = "ai-notes-widget://open";
const isOpenRequest = (args) =>
  args.some((arg) => arg === openMemoUrl || arg === openMemoUrl + "/");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

let tray;
let stickyWindow;
let openRequested = isOpenRequest(process.argv);
app.on("second-instance", (_event, args) => {
  if (!isOpenRequest(args)) return;
  if (stickyWindow) stickyWindow.show();
  else openRequested = true;
});

app.whenReady().then(() => {
  // 웹 설정에서 포스트잇 앱을 다시 실행할 수 있게 등록한다.
  const registered = process.defaultApp
    ? app.setAsDefaultProtocolClient("ai-notes-widget", process.execPath, [__dirname])
    : app.setAsDefaultProtocolClient("ai-notes-widget");
  if (!registered) console.warn("포스트잇 실행 링크를 등록하지 못했어요.");
  //	Electron이 준비되면 안에 있는 코드를 실행
  const memoPath = path.join(app.getPath("userData"), "memo.txt");
  // 저장된 메모를 읽고, 처음 실행할 때 빈문자열을 반환
  ipcMain.handle("memo:load", async () => {
    try {
      return await fs.readFile(memoPath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return "";
      throw error;
    }
  });
  // 포스트잇의 글을 파일에 저장
  ipcMain.handle("memo:save", async (_event, text) => {
    //ipcMain포스트잇 화면에서 보낸 요청을 Electron 메인 프로세스가 받아 처리하게 해 주는 기능
    if (typeof text !== "string")
      throw new Error("메모는 글자만 저장할 수 있어요");
    await fs.writeFile(memoPath, text, "utf8");
  });

  const sticky = new BrowserWindow({
    //포스트잇 생성
    width: 320,
    height: 450,
    show: false,
    skipTaskbar: true,
    frame: false,
    maximizable: false,
    backgroundColor: "#fff5bc",
    title: "AI Notes 포스트잇",
    alwaysOnTop: true, //다른창위에 생성
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  //창연결
  async function setMemoVisible(visible) {
    if (visible) {
      sticky.show();
    } else {
      sticky.hide();
    }
  }
  //숨긴 아이콘
  tray = new Tray(path.join(__dirname, "tray-icon.png"));
  tray.setToolTip("AI Notes 포스트잇");
  //닫기
  tray.setContextMenu(
    Menu.buildFromTemplate([{ label: "앱 종료", role: "quit" }]),
  );

  tray.on("click", async () => {
    try {
      await setMemoVisible(!sticky.isVisible());
    } catch (error) {
      console.error("포스트잇 창을 전환하지 못했습니다.", error);
    }
  });

  ipcMain.on("memo:move", (event, dx, dy) => {
    if (
      event.sender !== sticky.webContents ||
      !Number.isSafeInteger(dx) ||
      !Number.isSafeInteger(dy)
    )
      return;
    const [x, y] = sticky.getPosition();
    sticky.setPosition(x + dx, y + dy);
  });

  let expandedSize;
  let normalSize;
  ipcMain.on("memo:toggle-size", (event) => {
    if (event.sender !== sticky.webContents || expandedSize) return;

    const bounds = sticky.getBounds();
    const { workArea } = screen.getDisplayMatching(bounds);
    const [width, height] = normalSize ?? [bounds.width * 2, bounds.height * 2];
    const nextWidth = Math.min(width, workArea.width);
    const nextHeight = Math.min(height, workArea.height);
    sticky.setBounds({
      x: Math.max(
        workArea.x,
        Math.min(bounds.x, workArea.x + workArea.width - nextWidth),
      ),
      y: Math.max(
        workArea.y,
        Math.min(bounds.y, workArea.y + workArea.height - nextHeight),
      ),
      width: nextWidth,
      height: nextHeight,
    });
    normalSize = normalSize ? undefined : [bounds.width, bounds.height];
  });
  ipcMain.handle("memo:toggle-fold", (event) => {
    if (event.sender !== sticky.webContents) return false;

    const bounds = sticky.getBounds();

    // 접고 펼칠 때 창의 왼쪽 끝을 기준으로 크기를 바꾼다.
    if (expandedSize) {
      const [width, height] = expandedSize;
      sticky.setResizable(true);
      sticky.setBounds({ ...bounds, width, height });
      expandedSize = undefined;
      return false;
    }

    expandedSize = [bounds.width, bounds.height];
    const width = 64;
    sticky.setBounds({ ...bounds, width, height: 44 });
    sticky.setResizable(false);
    return true;
  });

  ipcMain.handle("memo:hide", async (event) => {
    if (event.sender === sticky.webContents) await setMemoVisible(false);
  });

  const pending = new Map();
  ipcMain.handle("memo:append-result", (event, id, saved) => {
    if (event.sender !== sticky.webContents) return;
    pending.get(id)?.(saved === true);
  });

  // 새 글을 입력칸에 붙인 뒤 저장이 끝났을 때 웹 화면에 성공을 알린다.
  const bridge = startMemoBridge(
    (text) =>
      new Promise((resolve, reject) => {
        if (sticky.isDestroyed() || sticky.webContents.isLoading()) {
          reject(new Error("포스트잇이 아직 준비되지 않았어요."));
          return;
        }
        const id = randomUUID();
        const timer = setTimeout(() => pending.get(id)?.(false), 5000);
        pending.set(id, (saved) => {
          clearTimeout(timer);
          pending.delete(id);
          if (saved) resolve();
          else reject(new Error("포스트잇에 저장하지 못했어요."));
        });
        sticky.webContents.send("memo:append", id, text);
      }),
    setMemoVisible,
    //창이보이는 상태인지, 숨긴상태인지 확인
    () => sticky.isVisible(),
  );
  sticky.on("closed", () => {
    bridge.close();
    for (const finish of pending.values()) finish(false);
  });

  stickyWindow = sticky;
  sticky.loadFile(path.join(__dirname, "index.html")).then(() => {
    if (openRequested && !sticky.isDestroyed()) sticky.show();
  }).catch((error) => console.error("포스트잇 화면을 불러오지 못했어요.", error));
  //main.cjs와 같은 폴더에 있는 index.html을 찾아 창 안에 띄움
});

app.on("window-all-closed", () => app.quit());
//	Electron의 마지막 창을 닫으면 포스트잇 앱도 종료
