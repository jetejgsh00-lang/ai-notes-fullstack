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
  clipboard,
  shell, //브라우저에서 주소를여는 기능
} = require("electron");
//	Electron에서 app과 BrowserWindow를 가져옴
// app은 앱 시작·종료를,
// BrowserWindow는 창 생성을 담당
const fs = require("node:fs/promises");

const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { startMemoBridge } = require("./memo-bridge.cjs");
const {
  createWidgetSnapshot,
  hasLegacyMemo,
  restoreWidgetSnapshot,
} = require("./memo-snapshot.cjs");
const { bytes, text } = require("node:stream/consumers");
const { resolve } = require("node:dns");
//	파일 경로를 조합할 때 쓰는 Node.js 기능

const openMemoUrl = "ai-notes-widget://open";
const isOpenRequest = (args) =>
  args.some((arg) => arg === openMemoUrl || arg === openMemoUrl + "/");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

let tray;
let showStickyWindow;
let openRequested = isOpenRequest(process.argv);
app.on("second-instance", (_event, args) => {
  if (!isOpenRequest(args)) return;
  if (showStickyWindow) void showStickyWindow(true);
  else openRequested = true;
});

app.whenReady().then(async () => {
  // 웹 설정에서 포스트잇 앱을 다시 실행할 수 있게 등록한다.
  const registered = process.defaultApp
    ? app.setAsDefaultProtocolClient("ai-notes-widget", process.execPath, [
        __dirname,
      ])
    : app.setAsDefaultProtocolClient("ai-notes-widget");
  if (!registered) console.warn("포스트잇 실행 링크를 등록하지 못했어요.");

  // 위젯을 단독으로 다시 열 때도 마지막으로 받은 테마를 적용한다.
  const memoThemePath = path.join(app.getPath("userData"), "memo-theme.txt");
  const memoThemeBackgrounds = { light: "#ffffff", dark: "#343840", paper: "#fff7e7", gray: "#e8edf1" };
  let memoTheme = "light";
  try {
    const storedTheme = (await fs.readFile(memoThemePath, "utf8")).trim();
    if (Object.hasOwn(memoThemeBackgrounds, storedTheme)) memoTheme = storedTheme;
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("저장된 포스트잇 테마를 읽지 못했어요.");
  }

  //계정 폴더 경로 만들기
  function getAccountMemoDirectory(userId) {
    //계정이 바뀌면 메모를 읽고 쓰는 폴더도 바뀜

    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new Error("올바르지 않은 회원 번호예요.");
    }

    return path.join(app.getPath("userData"), "accounts", String(userId));
  }
  let activeUserId = null;
  // 잠근 계정은 로그인으로 다시 확인할 때까지 열지 않는다.
  let accountLocked = false;

  // 앱을 시작할 때 마지막 계정과 잠금 상태를 읽는다.
  const accountStatePath = path.join(
    app.getPath("userData"),
    "memo-account.json",
  );

  try {
    const state = JSON.parse(await fs.readFile(accountStatePath, "utf8"));
    if (Number.isSafeInteger(state.userId) && state.userId > 0) {
      activeUserId = state.userId;
      accountLocked = state.locked === true;
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn("마지막 위젯 계정을 읽지 못했어요.");
    }
  }

  // 계정을 연결하기 전에는 기존 저장 위치를 쓰고 연결 후에는 회원 폴더를 사용한다.
  function getMemoStorageDirectory() {
    return activeUserId === null
      ? app.getPath("userData")
      : getAccountMemoDirectory(activeUserId);
  }

  //Electron이 Spring 서버에 전환 코드를 보내 회원 번호를 확인
  async function redeemWidgetAccountLink(code) {
    const server = "http://127.0.0.1:8080";
    const csrfResponse = await fetch(`${server}/api/users/csrf`);
    //CSRF 토큰과 그 토큰을 발급받을 때 받은 쿠키를 같이 보냄
    if (!csrfResponse.ok) {
      throw new Error("서버에서 CSRF 토큰을 받지 못했습니다.");
    }

    const csrf = await csrfResponse.json();

    // 서버가 토큰을 발급할 때 만든 세션쿠키를 다음 요청에 보낸다.
    const cookie = csrfResponse.headers
      .getSetCookie()
      .map((value) => value.split(";", 1)[0])
      .join("; ");

    const response = await fetch(`${server}/api/users/widget-link/redeem`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        [csrf.headerName]: csrf.token,
      },
      body: JSON.stringify({ code }),
    });

    if (!response.ok) {
      throw new Error(
        `위젯 게정을 확인하지 못했습니다. (HTTP ${response.status})`,
      );
    }

    const { userId } = await response.json();
    return userId;
  }

  // 저장된 메모를 읽고, 처음 실행할 때 빈문자열을 반환
  ipcMain.handle("memo:load", async (event, memoId = "main") => {
    if (!canAccessMemo(event, memoId))
      throw new Error("메모에 접근할 수 없어요.");
    const { textPath } = getMemoPaths(memoId);
    try {
      const text = await fs.readFile(textPath, "utf8");
      const stored = await fs.readFile(textPath + ".format.json", "utf8").catch((error) => {
        if (error.code === "ENOENT") return "";
        throw error;
      });
      return { text, formatting: stored ? JSON.parse(stored) : [] };
    } catch (error) {
      if (error.code === "ENOENT") return { text: "", formatting: [] };
      throw error;
    }
  });
  // 포스트잇의 글을 파일에 저장
  ipcMain.handle("memo:save", async (event, text, memoId = "main", formatting = []) => {
    if (!canAccessMemo(event, memoId))
      throw new Error("메모에 접근할 수 없어요.");
    //ipcMain포스트잇 화면에서 보낸 요청을 Electron 메인 프로세스가 받아 처리하게 해 주는 기능
    if (typeof text !== "string") {
      throw new Error("메모는 글자만 저장할 수 있어요");
    }

    const { textPath } = getMemoPaths(memoId);
    //새탭의 메모 폴더는 처음저장할때 만듬
    await fs.mkdir(path.dirname(textPath), { recursive: true }); //웹이꺼져도 실행할수있게 폴더 경로를 만듬
    const metadata = JSON.stringify(formatting);
    if (!Array.isArray(formatting) || Buffer.byteLength(metadata) > 2_000_000) {
      throw new Error("메모 서식이 너무 큽니다.");
    }
    await fs.writeFile(textPath, text, "utf8");
    if (formatting.length) {
      await fs.writeFile(textPath + ".format.json", metadata, "utf8");
    } else {
      await fs.unlink(textPath + ".format.json").catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  });

  //탭마다 글과 캡쳐를 따로저장할 경로
  function getMemoPaths(memoId = "main") {
    const base = getMemoStorageDirectory();

    if (memoId === "main") {
      return {
        textPath: path.join(base, "memo.txt"),
        imagesPath: path.join(base, "memo-images"),
      };
    }

    if (typeof memoId !== "string" || !/^[0-9a-f-]{36}$/i.test(memoId)) {
      throw new Error("올바르지 않은 메모 ID예요.");
    }

    const directory = path.join(base, "memos", memoId);
    return {
      textPath: path.join(directory, "memo.txt"),
      imagesPath: path.join(directory, "images"),
    };
  }
  // 기본 메모와 추가 탭을 같은 목록으로 구성한다.
  //저장된 메모 탭의 ID를 불러온다.
  ipcMain.handle("memo:tabs-load", async () => {
    if (accountLocked) return [];
    // 탭 목록도 현재 로그인한 계정의 폴더를 읽는다.
    const memosDirectory = path.join(getMemoStorageDirectory(), "memos");
    await fs.mkdir(memosDirectory, { recursive: true });

    const entries = await fs.readdir(memosDirectory, { withFileTypes: true });
    const ids = entries
      .filter(
        (entry) => entry.isDirectory() && /^[0-9a-f-]{36}$/i.test(entry.name),
      )
      .map((entry) => entry.name);

    if (await hasLegacyMemo(getMemoStorageDirectory())) ids.unshift("main");
    return Promise.all(
      ids.map(async (id) => {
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
    if (accountLocked) throw new Error("메모장이 잠겨 있어요.");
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

  async function trashLegacyMemo() {
    const directory = getMemoStorageDirectory();
    const marker = path.join(directory, ".main-deleted");
    const staging = await fs.mkdtemp(path.join(directory, "deleted-memo-"));
    const moved = [];

    // 기존 첫 메모의 파일만 모아 휴지통으로 보낸다.
    try {
      for (const name of ["memo.txt", "memo-title.txt", "memo-images"]) {
        try {
          await fs.rename(path.join(directory, name), path.join(staging, name));
          moved.push(name);
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
      await fs.writeFile(marker, "");
      await shell.trashItem(staging);
    } catch (error) {
      for (const name of moved) {
        await fs.rename(path.join(staging, name), path.join(directory, name));
      }
      await fs.rm(marker, { force: true });
      await fs.rmdir(staging);
      throw error;
    }
  }

  ipcMain.handle("memo:tab-delete", async (event, memoId) => {
    if (
      !canAccessMemo(event, memoId) ||
      typeof memoId !== "string"
    ) {
      throw new Error("삭제할 수 없는 메모입니다.");
    }

    const { textPath } = getMemoPaths(memoId);
    // 메모 폴더를 Windows 휴지통으로 보낸다.
    if (memoId === "main") await trashLegacyMemo();
    else await shell.trashItem(path.dirname(textPath));
    const detached = detachedWindows.get(memoId);
    if (detached && !detached.isDestroyed()) {
      if (
        [...detachedWindows.values()].filter((window) => window === detached)
          .length === 1
      ) {
        deletedDetachedIds.add(memoId);
        detached.close();
      } else {
        detachedWindows.delete(memoId);
        if (!sticky.isDestroyed())
          sticky.webContents.send("memo:tab-reattached", memoId, true);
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
    //캡쳐마다 고유 아이디를 돌려줌
    return filename;
  });
  ipcMain.handle("memo:image-delete", async (event, memoId, imageId, copyToClipboard) => {
    if (!canAccessMemo(event, memoId) ||
        typeof imageId !== "string" || !/^[0-9a-f-]{36}\.png$/i.test(imageId)) {
      throw new Error("삭제할 수 없는 캡처입니다.");
    }
    const { imagesPath } = getMemoPaths(memoId);
    const imagePath = path.join(imagesPath, imageId);
    // 잘라낼 때는 클립보드 기록이 성공한 뒤에만 원본을 휴지통으로 보낸다.
    if (copyToClipboard === true) {
      const image = nativeImage.createFromBuffer(await fs.readFile(imagePath));
      if (image.isEmpty()) throw new Error("이미지를 복사할 수 없어요.");
      clipboard.writeImage(image);
    }
    await shell.trashItem(imagePath);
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
      //새로 붙여넣은 캡처와 저장된 캡처에 같은 ID를 붙임(옮길수있게 동일하게)
      images.map(async (entry) => ({
        id: entry.name,
        bytes: await fs.readFile(path.join(imagesPath, entry.name)),
      })),
    );
  });
  //캡처를 어느 문단 아래에 놓았는지 탭별로 저장(위치를 기억)
  ipcMain.handle("memo:image-layout-load", async (event, memoId) => {
    if (!canAccessMemo(event, memoId)) {
      throw new Error("메모에 접근할수 없습니다.");
    }

    const { imagesPath } = getMemoPaths(memoId);

    try {
      const saved = await fs.readFile(
        path.join(imagesPath, "layout.json"),
        "utf8",
      );
      const layout = JSON.parse(saved);
      return Array.isArray(layout) ? layout : [];
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  });
  ipcMain.handle("memo:image-layout-save", async (event, memoId, layout) => {
    // 요청한 창이 현재 메모의 캡처 배치를 저장할 수 있는지 확인한다.
    if (!canAccessMemo(event, memoId)) {
      throw new Error("메모에 접근 할수 없어요.");
    }

    if (
      !Array.isArray(layout) ||
      !layout.every(
        (item) =>
          typeof item?.imageId === "string" &&
          /^[0-9a-f-]{36}\.png$/i.test(item.imageId) &&
          Number.isSafeInteger(item.afterParagraph) &&
          item.afterParagraph >= 0,
      )
    ) {
      throw new Error("올바르지 않은 배치입니다.");
    }

    const { imagesPath } = getMemoPaths(memoId);
    await fs.mkdir(imagesPath, { recursive: true });
    await fs.writeFile(
      path.join(imagesPath, "layout.json"),
      JSON.stringify(layout),
      "utf8",
    );
  });

  //메모,캡쳐를 준비, 웹을 여는 기능
  let aiPageDraft = null;

  ipcMain.handle("memo:open-ai-page", async (event, text, memoId, layout) => {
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

    if (!text.trim() && imageNames.length === 0) {
      throw new Error("페이지로 만들 메모나 캡처가 없습니다.");
    }

    // 현재 편집 화면의 캡처 순서와 문단 위치를 초안에 담는다.
    const positions = new Map();
    const storedNames = new Set(imageNames);
    if (Array.isArray(layout)) {
      for (const item of layout) {
        if (storedNames.has(item?.imageId) && Number.isSafeInteger(item.afterParagraph) && item.afterParagraph >= 0) {
          positions.set(item.imageId, item.afterParagraph);
        }
      }
    }
    const orderedImages = [...positions.keys(), ...imageNames.filter((name) => !positions.has(name))];
    // 본문과 캡처 파일을 임시로 보관한다.
    const draftId = randomUUID();
    aiPageDraft = {
      id: draftId,
      text,
      imageNames: orderedImages,
      imageAfterParagraphs: orderedImages.map((name) => positions.get(name) ?? null),
      imagesPath,
      expiresAt: Date.now() + 5 * 60 * 1000,
    };

    const reusedTab = await bridge.offerMemoNavigation(draftId, activeUserId);
    // 탭이 이동 요청을 받지 못했을 때만 브라우저에서 새로 연다.
    if (!reusedTab && aiPageDraft?.id === draftId) {
      await shell.openExternal(`http://localhost:5173/mypage/widget-import#${draftId}`);
    }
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
    return { text: draft.text, images, imageAfterParagraphs: draft.imageAfterParagraphs };
  }
  // 메모마다 분리 창을 하나만 유지한다.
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
      backgroundColor: memoThemeBackgrounds[memoTheme],
      title: "AI Notes 포스트잇",
      alwaysOnTop: true, //다른창위에 생성
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        // 포스트잇 화면을 그리는 프로세스의 운영체제 접근을 제한한다.
        sandbox: true,
      },
    });
  }
  const sticky = createMemoWindow();
  //계정전환 확인
  const accountSwitchReplies = new Map();

  // 저장을 요청한 창과 요청 번호를 대조해 계정 전환 준비 상태를 갱신한다.
  ipcMain.on("memo:account-switch-ready", (event, requestId, saved) => {
    const reply = accountSwitchReplies.get(requestId);
    if (!reply || reply.sender !== event.sender) return;

    reply.finish(saved === true);
  });

  function waitForMemoWindowSave(memoWindow) {
    // 창마다 저장 확인을 기다리고 시간 안에 응답이 없으면 전환을 중단한다.
    if (memoWindow.isDestroyed()) return Promise.resolve(false);

    return new Promise((resolve) => {
      const sender = memoWindow.webContents;
      const requestId = randomUUID();

      function finish(saved) {
        clearTimeout(timeout);
        accountSwitchReplies.delete(requestId);
        resolve(saved);
      }

      //창이 응답 하지않으면 계정전환을 중단할수 있게한다.
      const timeout = setTimeout(() => finish(false), 5000);
      accountSwitchReplies.set(requestId, { sender, finish });

      try {
        sender.send("memo:prepare-account-switch", requestId);
        //requestId이번 저장 확인 요청과 그 응답을 짝짓는 번호
      } catch {
        finish(false);
      }
    });
  }

  // 잠긴 계정은 접근을 막고 분리된 메모는 해당 창에서만 읽고 쓸 수 있게 한다.
  function canAccessMemo(event, memoId) {
    if (accountLocked) return false;
    if (event.sender === sticky.webContents)
      return !detachedWindows.has(memoId);
    return detachedWindows.get(memoId)?.webContents === event.sender;
  }
  // 원래 창마다 드래그 중인 포스트잇 창을 하나씩 관리한다.
  const tabDragWindows = new Map();

  // 드래그가 끝나면 미리보기 창과 탭을 합칠 위치 표시를 정리한다.
  function stopTabDrag(senderId) {
    const drag = tabDragWindows.get(senderId);
    if (!drag) return;
    tabDragWindows.delete(senderId);
    clearInterval(drag.timer);
    if (drag.overMain && !sticky.isDestroyed())
      sticky.webContents.send("memo:tab-dock-preview", false);
    drag.source.removeListener("closed", drag.cleanup);
    if (!drag.preview.isDestroyed()) drag.preview.destroy();
  }

  function isInside(point, bounds) {
    return (
      point.x >= bounds.x &&
      point.x < bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y < bounds.y + bounds.height
    );
  }

  function placeDraggedMemo(window, point) {
    const { workArea } = screen.getDisplayNearestPoint(point);
    const [width, height] = window.getSize();
    const position = [
      Math.max(
        workArea.x,
        Math.min(Math.round(point.x) + 10, workArea.x + workArea.width - width),
      ),
      Math.max(
        workArea.y,
        Math.min(
          Math.round(point.y) + 12,
          workArea.y + workArea.height - height,
        ),
      ),
    ];
    const [x, y] = window.getPosition();
    if (x !== position[0] || y !== position[1]) window.setPosition(...position);
  }

  // 분리 창처럼 보이되 포인터 입력은 드래그를 시작한 창에 남겨둔다.
  ipcMain.on("memo:tab-drag-outside", (event, memoId, outside, title, text) => {
    const source = getMemoWindow(event);
    if (
      !source ||
      typeof memoId !== "string" ||
      (memoId !== "main" && !/^[0-9a-f-]{36}$/i.test(memoId)) ||
      typeof outside !== "boolean" ||
      !canAccessMemo(event, memoId)
    )
      return;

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
      backgroundColor: memoThemeBackgrounds[memoTheme],
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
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
        if (!drag.ready || preview.isDestroyed() || source.isDestroyed())
          return;
        const point = screen.getCursorScreenPoint();
        const overSource = isInside(point, source.getBounds());
        const overMain =
          source !== sticky &&
          !sticky.isDestroyed() &&
          sticky.isVisible() &&
          isInside(point, sticky.getBounds());
        const showDock = drag.outside && !overSource && overMain;
        if (drag.overMain !== showDock) {
          drag.overMain = showDock;
          if (!sticky.isDestroyed())
            sticky.webContents.send("memo:tab-dock-preview", showDock);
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

    const memoText =
      typeof text === "string"
        ? Promise.resolve(text.slice(0, 12000))
        : fs
            .readFile(getMemoPaths(memoId).textPath, "utf8")
            .then((value) => value.slice(0, 12000))
            .catch(() => "");
    Promise.all([
      preview.loadFile(path.join(__dirname, "drag-preview.html")),
      memoText,
    ])
      .then(async ([, value]) => {
        if (tabDragWindows.get(senderId) !== drag || preview.isDestroyed())
          return;
        const content = JSON.stringify({
          title:
            typeof title === "string" ? title.slice(0, 60) : "포스트잇 메모",
          text: value,
        });
        // 미리보기가 나타나기 전에 현재 위젯 테마를 적용한다.
        await preview.webContents.executeJavaScript(
          `{ document.documentElement.dataset.memoTheme = ${JSON.stringify(memoTheme)}; const memo = ${content}; document.querySelector("h1").textContent = memo.title; document.querySelector("pre").textContent = memo.text; }`,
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
    if (
      !sourceWindow ||
      typeof memoId !== "string" ||
      !canAccessMemo(event, memoId)
    ) {
      throw new Error("올바르지 않은 탭 분리 요청입니다.");
    }
    if (
      sourceWindow !== sticky &&
      [...detachedWindows.values()].filter((window) => window === sourceWindow)
        .length < 2
    ) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      placeDraggedMemo(sourceWindow, { x, y });
      return "repositioned";
    }

    const { textPath } = getMemoPaths(memoId);
    if (memoId !== "main") await fs.access(textPath);
    //이미 분리된 메모는 열린창을 다시 보여줌
    const existing = detachedWindows.get(memoId);
    if (existing && existing !== sourceWindow && !existing.isDestroyed())
      return false;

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
        if (!sticky.isDestroyed())
          sticky.webContents.send("memo:tab-reattached", id, deleted);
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

  // 잠긴 계정의 포스트잇은 웹이나 트레이에서 표시 요청이 와도 열지 않는다.
  async function setMemoVisible(visible) {
    if (visible && accountLocked) return;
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
    if (
      memoWindow === sticky ||
      [...detachedWindows.values()].includes(memoWindow)
    ) {
      return memoWindow;
    }
  }

  ipcMain.handle("memo:theme-get", (event) => {
    if (getMemoWindow(event)) return memoTheme;
  });

  let themeQueue = Promise.resolve();
  function setMemoTheme(theme) {
    // 연속 변경을 저장 순서대로 반영하고 분리 창에도 같은 테마를 보낸다.
    const updated = themeQueue.then(async () => {
      if (!Object.hasOwn(memoThemeBackgrounds, theme) || theme === memoTheme) return;
      await fs.mkdir(path.dirname(memoThemePath), { recursive: true });
      await fs.writeFile(memoThemePath, theme, "utf8");
      memoTheme = theme;
      for (const memoWindow of new Set([sticky, ...detachedWindows.values()])) {
        if (memoWindow.isDestroyed()) continue;
        memoWindow.setBackgroundColor(memoThemeBackgrounds[theme]);
        if (!memoWindow.webContents.isLoading()) memoWindow.webContents.send("memo:theme-change", theme);
      }
      for (const { preview } of tabDragWindows.values()) {
        if (preview.isDestroyed()) continue;
        preview.setBackgroundColor(memoThemeBackgrounds[theme]);
        if (!preview.webContents.isLoading()) {
          await preview.webContents.executeJavaScript(
            `document.documentElement.dataset.memoTheme = ${JSON.stringify(theme)};`,
          ).catch(() => {});
        }
      }
    });
    themeQueue = updated.catch(() => {});
    return updated;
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
    if (
      !memoWindow ||
      memoWindow === sticky ||
      detachedWindows.get(memoId) !== memoWindow ||
      !sticky.isVisible()
    )
      return false;

    // 분리 탭을 기본 창 안에 내려놓았을 때만 합친다.
    const bounds = sticky.getBounds();
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < bounds.x ||
      x >= bounds.x + bounds.width ||
      y < bounds.y ||
      y >= bounds.y + bounds.height
    )
      return false;

    if (
      [...detachedWindows.values()].filter((window) => window === memoWindow)
        .length > 1
    ) {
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
    if (normalSize) normalSizes.delete(memoWindow);
    else normalSizes.set(memoWindow, [bounds.width, bounds.height]);
  });

  // 메모를 접기 전의 크기를 기억해 다시 펼칠 때 복원한다.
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

  // 기본 창을 닫으면 트레이에서 다시 열 수 있도록 숨긴다.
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
  //메모창의 저장이 끝나면 계정을 바꾸고 새계정의 메모를 불러옴
  let switchingAccount = false;

  async function switchMemoAccount(code) {
    if (switchingAccount) {
      throw new Error("이미 계정을 전환하고 있습니다.");
    }

    switchingAccount = true;
    let windows = [];

    try {
      const userId = await redeemWidgetAccountLink(code);
      getAccountMemoDirectory(userId); // 확인한 회원번호의 형식을 검사
      if (userId === activeUserId && !accountLocked) return;

      windows = [...new Set([sticky, ...detachedWindows.values()])].filter(
        (window) => !window.isDestroyed(),
      );

      // 잠긴 창은 숨길 때 저장을 마쳤으므로 다시 확인할 필요가 없다.
      const results = accountLocked
        ? []
        : await Promise.all(windows.map(waitForMemoWindowSave));
      if (!results.every(Boolean)) {
        throw new Error("저장되지 않은 메모가 있어 계벙을 바꾸지 못했습니다.");
      }
      // 모든 창이 저장을 마친 뒤 마지막으로 사용한 계정을 기록한다.
      const temporaryPath = `${accountStatePath}.tmp`;
      await fs.writeFile(
        temporaryPath,
        JSON.stringify({ userId, locked: false }),
        "utf8",
      );
      await fs.rename(temporaryPath, accountStatePath);

      //이전 계정의 분리창과 AI 가져오기 초안을 정리
      for (const window of windows) {
        if (window !== sticky && !window.isDestroyed()) window.close();
      }
      aiPageDraft = null;

      activeUserId = userId;
      accountLocked = false;
      await sticky.loadFile(path.join(__dirname, "index.html"));
    } catch (error) {
      for (const window of windows) {
        if (!window.isDestroyed()) {
          window.webContents.send("memo:cancel-account-switch");
        }
      }
      throw error;
    } finally {
      switchingAccount = false;
    }
  }
  //메모장 숨기기를 하고 잠금
  async function lockMemoAccount(code) {
    if (switchingAccount) {
      throw new Error("이미 메모장 계정을 변경하고 있어요.");
    }

    switchingAccount = true;
    let windows = [];

    try {
      // 로그아웃하는 계정이 현재 위젯 계정과 같은지 확인한다.
      const userId = await redeemWidgetAccountLink(code);
      if (userId !== activeUserId) {
        throw new Error("현재 위젯에 연결된 계정과 달라요.");
      }
      if (accountLocked) return;

      windows = [...new Set([sticky, ...detachedWindows.values()])].filter(
        (window) => !window.isDestroyed(),
      );

      const results = await Promise.all(windows.map(waitForMemoWindowSave));
      if (!results.every(Boolean)) {
        throw new Error("저장되지 않은 메모가 있어 잠그지 못했습니다.");
      }

      //숨기기 설정을 저장해 위젯을 다시 시작해도 잠금을 유지
      const temporaryPath = accountStatePath + ".tmp";
      await fs.writeFile(
        temporaryPath,
        JSON.stringify({ userId, locked: true }),
        "utf8",
      );
      await fs.rename(temporaryPath, accountStatePath);

      accountLocked = true;
      aiPageDraft = null;
      sticky.hide();

      for (const window of windows) {
        if (window !== sticky && !window.isDestroyed()) window.close();
      }
    } catch (error) {
      for (const window of windows) {
        if (!window.isDestroyed()) {
          window.webContents.send("memo:cancel-account-switch");
        }
      }
      throw error;
    } finally {
      switchingAccount = false;
    }
  } //서버에서 확인한 일회용 코드로 계정을 확인

  async function exportMemoSnapshot(code) {
    if (switchingAccount) throw new Error("메모 계정 작업이 진행 중이에요.");

    switchingAccount = true;
    let windows = [];
    try {
      const userId = await redeemWidgetAccountLink(code);
      if (accountLocked || userId !== activeUserId) {
        throw new Error("웹 계정과 위젯 계정이 일치하지 않아요.");
      }

      // 열린 창의 자동 저장을 마치고 계정 폴더를 읽는다.
      windows = [...new Set([sticky, ...detachedWindows.values()])].filter(
        (window) => !window.isDestroyed(),
      );
      const results = await Promise.all(windows.map(waitForMemoWindowSave));
      if (!results.every(Boolean))
        throw new Error("저장되지 않은 메모가 있어요.");
      return await createWidgetSnapshot(
        getMemoStorageDirectory(),
        getMemoPaths,
      );
    } finally {
      for (const window of windows) {
        if (!window.isDestroyed())
          window.webContents.send("memo:cancel-account-switch");
      }
      switchingAccount = false;
    }
  }
  //현재 계정을 확인하고 열린 창의 저장을 마친 뒤 복원
  async function importMemoSnapshot(code, bytes) {
    if (switchingAccount) {
      throw new Error("메모 계정 작업이 진행 중이에요.");
    }

    switchingAccount = true;
    let windows = [];

    try {
      const userId = await redeemWidgetAccountLink(code);
      if (accountLocked || userId !== activeUserId) {
        throw new Error("웹 계정과 위젯 계정이 일치하지 않아요.");
      }

      windows = [...new Set([sticky, ...detachedWindows.values()])].filter(
        (window) => !window.isDestroyed(),
      );

      // 복원하기 전에 모든 창의 자동 저장을 끝낸다.
      const results = await Promise.all(windows.map(waitForMemoWindowSave));
      if (!results.every(Boolean)) {
        throw new Error("저장되지 않은 메모가 있어 복원하지 못했어요.");
      }

      await restoreWidgetSnapshot(bytes, getAccountMemoDirectory(userId));

      // 옛 메모를 표시하던 창과 AI 초안을 정리하고 기본 창을 다시 읽는다.
      aiPageDraft = null;
      for (const window of windows) {
        if (window !== sticky && !window.isDestroyed()) window.close();
      }

      await sticky.loadFile(path.join(__dirname, "index.html"));
    } catch (error) {
      for (const window of windows) {
        if (!window.isDestroyed()) {
          window.webContents.send("memo:cancel-account-switch");
        }
      }
      throw error;
    } finally {
      switchingAccount = false;
    }
  }

  // 새 글을 입력칸에 붙인 뒤 저장이 끝났을 때 웹 화면에 성공을 알린다.
  const bridge = startMemoBridge(
    (text) =>
      new Promise((resolve, reject) => {
        if (
          accountLocked ||
          switchingAccount ||
          sticky.isDestroyed() ||
          sticky.webContents.isLoading()
        ) {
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
    async (visible) => {
      if (visible && accountLocked) throw new Error("메모장이 잠겨 있어요.");
      await setMemoVisible(visible);
    },
    //창이보이는 상태인지, 숨긴상태인지 확인
    () => sticky.isVisible(),
    readAiPageDraft,
    // 서버에서 확인한 회원으로 메모 저장 경로를 전환한다.
    switchMemoAccount,
    //서버에서 회원 번호 확인 -> 열린 창의 저장 확인 -> 새 계정 폴더로 전환 (순서로 전환됨)
    lockMemoAccount,
    exportMemoSnapshot,
    // 서버 메모 복원도 같은 계정인지 확인하고 저장을 기다린다.
    importMemoSnapshot,
    setMemoTheme,
  );
  sticky.on("closed", () => {
    bridge.close();
    for (const finish of pending.values()) finish(false);
  });

  showStickyWindow = setMemoVisible;
  sticky
    .loadFile(path.join(__dirname, "index.html"))
    .then(() => {
      if (openRequested && !sticky.isDestroyed()) return setMemoVisible(true);
    })
    .catch((error) =>
      console.error("포스트잇 화면을 불러오지 못했어요.", error),
    );
  //main.cjs와 같은 폴더에 있는 index.html을 찾아 창 안에 띄움
});

app.on("window-all-closed", () => app.quit());
//	Electron의 마지막 창을 닫으면 포스트잇 앱도 종료
