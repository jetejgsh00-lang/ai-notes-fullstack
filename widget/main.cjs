//숨겨진 아이콘설정 : Tray

//포스트잇 ----------------------------------------------------
const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  shell, //브라우저에서 주소를여는 기능
} = require("electron");
//	Electron에서 app과 BrowserWindow를 가져옴
// app은 앱 시작·종료를,
// BrowserWindow는 창 생성을 담당
const fs = require("node:fs/promises");

const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { startMemoBridge } = require("./memo-bridge.cjs");
const { bytes, text } = require("node:stream/consumers");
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
    ? app.setAsDefaultProtocolClient("ai-notes-widget", process.execPath, [
        __dirname,
      ])
    : app.setAsDefaultProtocolClient("ai-notes-widget");
  if (!registered) console.warn("포스트잇 실행 링크를 등록하지 못했어요.");
  //	Electron이 준비되면 안에 있는 코드를 실행
  const memoPath = path.join(app.getPath("userData"), "memo.txt");
  // 저장된 메모를 읽고, 처음 실행할 때 빈문자열을 반환
  ipcMain.handle("memo:load", async (event, memoId = "main") => {
    if (!canAccessMemo(event, memoId)) throw new Error("메모에 접근할 수 없어요.");
    const { textPath } = getMemoPaths(memoId);
    try {
      return await fs.readFile(textPath, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return "";
      throw error;
    }
  });
  // 포스트잇의 글을 파일에 저장
  ipcMain.handle("memo:save", async (event, text, memoId = "main") => {
    if (!canAccessMemo(event, memoId)) throw new Error("메모에 접근할 수 없어요.");
    //ipcMain포스트잇 화면에서 보낸 요청을 Electron 메인 프로세스가 받아 처리하게 해 주는 기능
    if (typeof text !== "string") {
      throw new Error("메모는 글자만 저장할 수 있어요");
    }

    const { textPath } = getMemoPaths(memoId);
    //새탭의 메모 폴더는 처음저장할때 만듬
    await fs.mkdir(path.dirname(textPath), { recursive: true }); //웹이꺼져도 실행할수있게 폴더 경로를 만듬
    await fs.writeFile(textPath, text, "utf8");
  });
  //종료해도 포스트잇 내용유지
  const imageDirectory = path.join(app.getPath("userData"), "memo-images");
  //탭마다 글과 캡쳐를 따로저장할 경로
  function getMemoPaths(memoId = "main") {
    //기존 메모와 캡처는 메모1에서 그대로 읽음
    if (memoId === "main") {
      return { textPath: memoPath, imagesPath: imageDirectory };
    }

    if (typeof memoId !== "string" || !/^[0-9a-f-]{36}$/i.test(memoId)) {
      throw new Error("올바르지 않은 메모 ID 입니다.");
    }

    const directory = path.join(app.getPath("userData"), "memos", memoId);

    return {
      textPath: path.join(directory, "memo.txt"),
      imagesPath: path.join(directory, "images"),
    };
  }
  // +버튼이 새메모를 만들수있게 설정
  const memosDirectory = path.join(app.getPath("userData"), "memos");
  //저장된 메모 탭의 ID를 불러온다.
  ipcMain.handle("memo:tabs-load", async () => {
    await fs.mkdir(memosDirectory, { recursive: true });

    const entries = await fs.readdir(memosDirectory, { withFileTypes: true });
    const ids = entries
      .filter(
        (entry) => entry.isDirectory() && /^[0-9a-f-]{36}$/i.test(entry.name),
      )
      .map((entry) => entry.name);

    return Promise.all(
      ["main", ...ids].map(async (id) => {
        const { textPath } = getMemoPaths(id);
        try {
          const title = await fs.readFile(
            path.join(path.dirname(textPath), "memo-title.txt"),
            "utf8",
          );
          return { id, title };
        } catch (error) {
          if (error.code === "ENOENT") return { id, title: "" };
          throw error;
        }
      }),
    );
  });
  //다른 메모와 분리된 빈메모를 만든다.
  ipcMain.handle("memo:tab-create", async (event) => {
    const memoWindow = getMemoWindow(event);
    if (!memoWindow) throw new Error("메모 창을 찾을 수 없어요.");
    const memoId = randomUUID(); //새메모마다 고유번호만듬randomUUID
    const { textPath } = getMemoPaths(memoId);
    //fs는 파일을 읽고쓰는 Node.js모듈 require("node:fs/promises")에서 가져옴
    await fs.mkdir(path.dirname(textPath), { recursive: true });
    await fs.writeFile(textPath, "", "utf8");

    if (memoWindow !== sticky) detachedWindows.set(memoId, memoWindow);
    return memoId;
  });

  ipcMain.handle("memo:tab-rename", async (event, memoId, title) => {
    if (
      !canAccessMemo(event, memoId) ||
      typeof memoId !== "string" ||
      typeof title !== "string" ||
      !title.trim() ||
      title.trim().length > 60
    ) {
      throw new Error("올바르지 않은 메모 제목입니다.");
    }

    const { textPath } = getMemoPaths(memoId);
    await fs.writeFile(
      path.join(path.dirname(textPath), "memo-title.txt"),
      title.trim(),
      "utf8",
    );
  });

  ipcMain.handle("memo:tab-delete", async (event, memoId) => {
    if (
      !canAccessMemo(event, memoId) ||
      typeof memoId !== "string" ||
      memoId === "main"
    ) {
      throw new Error("삭제할 수 없는 메모입니다.");
    }

    const { textPath } = getMemoPaths(memoId);
    // 메모 폴더를 Windows 휴지통으로 보낸다.
    await shell.trashItem(path.dirname(textPath));
    const detached = detachedWindows.get(memoId);
    if (detached && !detached.isDestroyed()) {
      if ([...detachedWindows.values()].filter((window) => window === detached).length === 1) {
        deletedDetachedIds.add(memoId);
        detached.close();
      } else {
        detachedWindows.delete(memoId);
        if (!sticky.isDestroyed()) sticky.webContents.send("memo:tab-reattached", memoId, true);
      }
    }
  });

  ipcMain.handle("memo:image-save", async (event, bytes, memoId) => {
    const { imagesPath } = getMemoPaths(memoId);
    if (!canAccessMemo(event, memoId)) {
      throw new Error("포스트잇 창에서만 이미지를 저장할 수 있어요.");
    }

    if (!(bytes instanceof Uint8Array) || bytes.byteLength > 10 * 1024 * 1024) {
      throw new Error("10MB 이하의 이미지를 붙여주세요.");
    }

    // 이미지로 읽을 수있는 데이터인지 확인한뒤 png로 저장
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    if (image.isEmpty()) {
      throw new Error("이미지를 읽을 수 없어요.");
    }

    await fs.mkdir(imagesPath, { recursive: true });
    const filename = `${randomUUID()}.png`;
    await fs.writeFile(path.join(imagesPath, filename), image.toPNG());
  });
  //위젯을 다시부르면 저장된 캡쳐를 불러옴
  ipcMain.handle("memo:image-load", async (event, memoId) => {
    const { imagesPath } = getMemoPaths(memoId);
    if (!canAccessMemo(event, memoId)) {
      throw new Error("포스트잇 창에서만 이미지를 불러올수 있습니다.");
    }

    //fs는 파일과 폴더를 다룸
    //처음 실행에도 빈 목록을 불러올수있게 폴더를 준비
    await fs.mkdir(imagesPath, { recursive: true });

    const entries = await fs.readdir(imagesPath, { withFileTypes: true });
    const images = entries.filter(
      (entry) => entry.isFile() && /^[0-9a-f-]{36}\.png$/i.test(entry.name),
    );

    return Promise.all(
      images.map((entry) => fs.readFile(path.join(imagesPath, entry.name))),
    );
  });
  //메모,캡쳐를 준비, 웹을 여는 기능
  let aiPageDraft = null;

  ipcMain.handle("memo:open-ai-page", async (event, text, memoId) => {
    const { imagesPath } = getMemoPaths(memoId);
    if (!canAccessMemo(event, memoId) || typeof text !== "string") {
      throw new Error("올바르지 않은 페이지 만들기 요청입니다.");
    }

    await fs.mkdir(imagesPath, { recursive: true });
    const entries = await fs.readdir(imagesPath, { withFileTypes: true });
    const imageNames = entries
      .filter(
        (entry) => entry.isFile() && /^[0-9a-f-]{36}\.png$/i.test(entry.name),
      )
      .map((entry) => entry.name);

    const memoText = text.trim();
    if (!memoText && imageNames.length === 0) {
      throw new Error("페이지로 만들 메모나 캡처가 없습니다.");
    }

    //본문과 캡처 파일을 임시로 보관
    const draftId = randomUUID();
    aiPageDraft = {
      id: draftId,
      text: memoText,
      imageNames,
      imagesPath,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };

    await shell.openExternal(
      `http://localhost:5173/mypage/widget-import#${draftId}`,
    );
  });
  //웹에서 임시번호로  메모,캡쳐를 읽게 연결
  async function readAiPageDraft(id) {
    const draft = aiPageDraft;
    if (!draft || draft.id !== id || Date.now() >= draft.expiresAt) {
      return null;
    }

    const images = await Promise.all(
      draft.imageNames.map(async (name) => {
        const bytes = await fs.readFile(path.join(draft.imagesPath, name));
        return `data:image/png;base64,${bytes.toString("base64")}`; //브라우저 표시주소
      }),
    );
    return { text: draft.text, images };
  }
  //창 분리기능//// 메모 ID마다 분리된 창을 하나씩 관리한다.
  const detachedWindows = new Map();
  const deletedDetachedIds = new Set();
  //기본 창과 분리 창이 같은 설정을 씀
  function createMemoWindow() {
    return new BrowserWindow({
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
  }
  const sticky = createMemoWindow();
  //분리 창에서도 캡처를 불러오고, ×로 닫음
  function canAccessMemo(event, memoId) {
    if (event.sender === sticky.webContents) return !detachedWindows.has(memoId);
    return detachedWindows.get(memoId)?.webContents === event.sender;
  }
  // 원래 창마다 드래그 중인 포스트잇 창을 하나씩 관리한다.
  const tabDragWindows = new Map();

  function stopTabDrag(senderId) {
    const drag = tabDragWindows.get(senderId);
    if (!drag) return;
    tabDragWindows.delete(senderId);
    clearInterval(drag.timer);
    if (drag.overMain && !sticky.isDestroyed()) sticky.webContents.send("memo:tab-dock-preview", false);
    drag.source.removeListener("closed", drag.cleanup);
    if (!drag.preview.isDestroyed()) drag.preview.destroy();
  }

  function isInside(point, bounds) {
    return point.x >= bounds.x && point.x < bounds.x + bounds.width &&
      point.y >= bounds.y && point.y < bounds.y + bounds.height;
  }

  function placeDraggedMemo(window, point) {
    const { workArea } = screen.getDisplayNearestPoint(point);
    const [width, height] = window.getSize();
    const position = [
      Math.max(workArea.x, Math.min(Math.round(point.x) + 10, workArea.x + workArea.width - width)),
      Math.max(workArea.y, Math.min(Math.round(point.y) + 12, workArea.y + workArea.height - height)),
    ];
    const [x, y] = window.getPosition();
    if (x !== position[0] || y !== position[1]) window.setPosition(...position);
  }

  // 분리 창처럼 보이되 포인터 입력은 드래그를 시작한 창에 남겨둔다.
  ipcMain.on("memo:tab-drag-outside", (event, memoId, outside, title, text) => {
    const source = getMemoWindow(event);
    if (!source || typeof memoId !== "string" || !/^[0-9a-f-]{36}$/i.test(memoId) ||
        typeof outside !== "boolean" || !canAccessMemo(event, memoId)) return;

    const senderId = event.sender.id;
    const existing = tabDragWindows.get(senderId);
    if (existing?.memoId === memoId) {
      existing.outside = outside;
      existing.update();
      return;
    }
    if (!outside) return;
    stopTabDrag(senderId);

    const preview = new BrowserWindow({
      width: 320,
      height: 450,
      show: false,
      skipTaskbar: true,
      frame: false,
      focusable: false,
      alwaysOnTop: true,
      backgroundColor: "#fff5bc",
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    preview.setIgnoreMouseEvents(true);

    const drag = {
      memoId,
      source,
      preview,
      outside: true,
      ready: false,
      overMain: false,
      cleanup: () => stopTabDrag(senderId),
      update() {
        if (!drag.ready || preview.isDestroyed() || source.isDestroyed()) return;
        const point = screen.getCursorScreenPoint();
        const overSource = isInside(point, source.getBounds());
        const overMain = source !== sticky && !sticky.isDestroyed() && sticky.isVisible() &&
          isInside(point, sticky.getBounds());
        const showDock = drag.outside && !overSource && overMain;
        if (drag.overMain !== showDock) {
          drag.overMain = showDock;
          if (!sticky.isDestroyed()) sticky.webContents.send("memo:tab-dock-preview", showDock);
        }
        if (!drag.outside || overSource || overMain) {
          if (preview.isVisible()) preview.hide();
          return;
        }
        placeDraggedMemo(preview, point);
        if (!preview.isVisible()) preview.showInactive();
      },
    };
    tabDragWindows.set(senderId, drag);
    source.once("closed", drag.cleanup);
    // 위젯 밖에서도 화면 좌표로 커서를 따라간다.
    drag.timer = setInterval(drag.update, 16);

    const memoText = typeof text === "string"
      ? Promise.resolve(text.slice(0, 12000))
      : fs.readFile(getMemoPaths(memoId).textPath, "utf8").then((value) => value.slice(0, 12000)).catch(() => "");
    Promise.all([preview.loadFile(path.join(__dirname, "drag-preview.html")), memoText])
      .then(async ([, value]) => {
        if (tabDragWindows.get(senderId) !== drag || preview.isDestroyed()) return;
        const content = JSON.stringify({
          title: typeof title === "string" ? title.slice(0, 60) : "포스트잇 메모",
          text: value,
        });
        await preview.webContents.executeJavaScript(
          `{ const memo = ${content}; document.querySelector("h1").textContent = memo.title; document.querySelector("pre").textContent = memo.text; }`,
        );
        if (tabDragWindows.get(senderId) !== drag) return;
        drag.ready = true;
        drag.update();
      })
      .catch(() => {
        if (tabDragWindows.get(senderId) === drag) stopTabDrag(senderId);
      });
  });

  ipcMain.on("memo:tab-drag-end", (event) => stopTabDrag(event.sender.id));

  //탭분리요청을 받고 새창을 염
  ipcMain.handle("memo:tab-detach", async (event, memoId, x, y) => {
    const sourceWindow = getMemoWindow(event);
    if (!sourceWindow || typeof memoId !== "string" || memoId === "main" ||
        !canAccessMemo(event, memoId)) {
      throw new Error("올바르지 않은 탭 분리 요청입니다.");
    }
    if (sourceWindow !== sticky &&
        [...detachedWindows.values()].filter((window) => window === sourceWindow).length < 2) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      placeDraggedMemo(sourceWindow, { x, y });
      return "repositioned";
    }

    const { textPath } = getMemoPaths(memoId);
    if (memoId !== "main") await fs.access(textPath);
    //이미 분리된 메모는 열린창을 다시 보여줌
    const existing = detachedWindows.get(memoId);
    if (existing && existing !== sourceWindow && !existing.isDestroyed()) return false;

    const memoWindow = createMemoWindow();
    if (Number.isFinite(x) && Number.isFinite(y)) {
      placeDraggedMemo(memoWindow, { x, y });
    }

    detachedWindows.set(memoId, memoWindow);

    memoWindow.once("closed", () => {
      for (const [id, window] of detachedWindows) {
        if (window !== memoWindow) continue;
        detachedWindows.delete(id);
        const deleted = deletedDetachedIds.delete(id);
        if (!sticky.isDestroyed()) sticky.webContents.send("memo:tab-reattached", id, deleted);
      }
    });

    try {
      await memoWindow.loadFile(path.join(__dirname, "index.html"), {
        query: { memoId },
      });
      if (memoWindow.isDestroyed()) return false;
      memoWindow.show();
      return true;
    } catch (error) {
      if (sourceWindow !== sticky && !sourceWindow.isDestroyed()) {
        detachedWindows.set(memoId, sourceWindow);
      }
      if (!memoWindow.isDestroyed()) memoWindow.destroy();
      throw error;
    }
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

  function getMemoWindow(event) {
    const memoWindow = BrowserWindow.fromWebContents(event.sender);
    if (memoWindow === sticky || [...detachedWindows.values()].includes(memoWindow)) {
      return memoWindow;
    }
  }

  ipcMain.on("memo:move", (event, dx, dy) => {
    if (!Number.isSafeInteger(dx) || !Number.isSafeInteger(dy)) return;
    const memoWindow = getMemoWindow(event);
    if (!memoWindow) return;
    const [x, y] = memoWindow.getPosition();
    memoWindow.setPosition(x + dx, y + dy);
  });

  ipcMain.handle("memo:tab-reattach", (event, memoId, x, y) => {
    const memoWindow = getMemoWindow(event);
    if (!memoWindow || memoWindow === sticky || detachedWindows.get(memoId) !== memoWindow || !sticky.isVisible()) return false;

    // 분리 탭을 기본 창 안에 내려놓았을 때만 합친다.
    const bounds = sticky.getBounds();
    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        x < bounds.x || x >= bounds.x + bounds.width ||
        y < bounds.y || y >= bounds.y + bounds.height) return false;

    if ([...detachedWindows.values()].filter((window) => window === memoWindow).length > 1) {
      detachedWindows.delete(memoId);
      sticky.webContents.send("memo:tab-reattached", memoId, false);
      return "moved";
    }

    setImmediate(() => {
      if (!memoWindow.isDestroyed()) memoWindow.close();
      if (!sticky.isDestroyed()) sticky.focus();
    });
    return "closing";
  });

  // 접기와 확대 상태는 창마다 따로 관리한다.
  const foldedSizes = new WeakMap();
  const normalSizes = new WeakMap();

  ipcMain.on("memo:toggle-size", (event) => {
    const memoWindow = getMemoWindow(event);
    if (!memoWindow || foldedSizes.has(memoWindow)) return;

    const bounds = memoWindow.getBounds();
    const { workArea } = screen.getDisplayMatching(bounds);
    const normalSize = normalSizes.get(memoWindow);
    const [width, height] = normalSize ?? [bounds.width * 2, bounds.height * 2];
    const nextWidth = Math.min(width, workArea.width);
    const nextHeight = Math.min(height, workArea.height);
    memoWindow.setBounds({
      x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - nextWidth)),
      y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - nextHeight)),
      width: nextWidth,
      height: nextHeight,
    });
    if (normalSize) normalSizes.delete(memoWindow);
    else normalSizes.set(memoWindow, [bounds.width, bounds.height]);
  });

  ipcMain.handle("memo:toggle-fold", (event) => {
    const memoWindow = getMemoWindow(event);
    if (!memoWindow) return false;

    const bounds = memoWindow.getBounds();
    const expandedSize = foldedSizes.get(memoWindow);
    if (expandedSize) {
      const [width, height] = expandedSize;
      memoWindow.setResizable(true);
      memoWindow.setBounds({ ...bounds, width, height });
      foldedSizes.delete(memoWindow);
      return false;
    }

    foldedSizes.set(memoWindow, [bounds.width, bounds.height]);
    memoWindow.setBounds({ ...bounds, width: 64, height: 44 });
    memoWindow.setResizable(false);
    return true;
  });

  ipcMain.handle("memo:hide", async (event) => {
    if (event.sender === sticky.webContents) {
      await setMemoVisible(false);
      return;
    }

    for (const memoWindow of detachedWindows.values()) {
      if (event.sender === memoWindow.webContents) {
        memoWindow.close();
        return;
      }
    }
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
    readAiPageDraft, //임시데이터
  );
  sticky.on("closed", () => {
    bridge.close();
    for (const finish of pending.values()) finish(false);
  });

  stickyWindow = sticky;
  sticky
    .loadFile(path.join(__dirname, "index.html"))
    .then(() => {
      if (openRequested && !sticky.isDestroyed()) sticky.show();
    })
    .catch((error) =>
      console.error("포스트잇 화면을 불러오지 못했어요.", error),
    );
  //main.cjs와 같은 폴더에 있는 index.html을 찾아 창 안에 띄움
});

app.on("window-all-closed", () => app.quit());
//	Electron의 마지막 창을 닫으면 포스트잇 앱도 종료
