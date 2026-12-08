//메모불러오기, 자동 저장연결
const memo = document.getElementById("memo");

//메모나 캡쳐가있을때 AI로 페이지만듬
const memoImages = document.getElementById("memo-images");
const createPageButton = document.getElementById("memo-create-page");

let openingAiPage = false;
createPageButton.addEventListener("click", async () => {
  if (memo.readOnly || openingAiPage) return;
  const status = document.getElementById("memo-status");
  const memoId = activeMemoId;
  const text = memo.value.trim();
  status.textContent = "";
  openingAiPage = true;
  refreshCreatePageButton();

  try {
    await saveQueue;
    await window.memoApi.openAiPage(text, memoId);
  } catch {
    status.textContent = "AI 페이지 만들기 화면을 열지 못했어요.";
  } finally {
    openingAiPage = false;
    refreshCreatePageButton();
  }
});

function refreshCreatePageButton() {
  const hasText = memo.value.trim().length > 0;
  const hasImages = memoImages.childElementCount > 0;

  createPageButton.disabled =
    memo.readOnly || openingAiPage || (!hasText && !hasImages);
}

let saveQueue = Promise.resolve();
const pendingDrafts = new Map();
const saveState = document.getElementById("memo-save-state");
const retrySave = document.getElementById("memo-retry-save");

function updateSaveState(message, failed = false) {
  saveState.textContent = message;
  saveState.toggleAttribute("data-failed", failed);
  retrySave.hidden = !failed;
}

retrySave.addEventListener("click", () => {
  const draft = pendingDrafts.get(activeMemoId);
  if (draft) void saveMemo(draft.text).catch(() => {});
});
//+로 새탭을만듬, 탑을눌러 글을불러옴
const tabList = document.getElementById("memo-tab-list");
const addTabButton = document.getElementById("memo-add-tab");
const memoListMenu = document.getElementById("memo-list-menu");
const allTabs = document.getElementById("memo-all-tabs");
window.memoApi.onTabDockPreview((visible) => {
  tabList.toggleAttribute("data-dock-preview", visible);
});

document.addEventListener("pointerdown", (event) => {
  if (memoListMenu.open && !memoListMenu.contains(event.target))
    memoListMenu.open = false;
});
memoListMenu.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && memoListMenu.open) {
    event.preventDefault();
    memoListMenu.open = false;
    memoListMenu.querySelector("summary").focus();
  }
});

const memoTitles = new Map();
let memoIds = ["main"]; //탭 개수

//분리 창이 전달받은 메모 ID로 시작
const detachedMemoId = new URLSearchParams(window.location.search).get(
  "memoId",
);
let activeMemoId = detachedMemoId ?? "main";
//분리창위치값받기
const detachedIds = new Set();

window.memoApi.onTabReattached(async (id, deleted) => {
  detachedIds.delete(id);
  if (deleted) {
    memoIds = memoIds.filter((memoId) => memoId !== id);
    memoTitles.delete(id);
  } else {
    try {
      const tabs = await window.memoApi.loadTabs();
      const tab = tabs.find((item) => item.id === id);
      if (tab) {
        memoTitles.set(id, tab.title);
        if (!memoIds.includes(id)) memoIds.push(id);
      }
    } catch (error) {
      console.error("메모 제목을 갱신하지 못했어요.", error);
    }
  }
  renderTabs();
});

async function loadMemo() {
  memo.readOnly = true;

  try {
    const memoId = activeMemoId;
    memoImages.replaceChildren();
    memo.value = await window.memoApi.load(memoId);
    updateSaveState("자동 저장");
    try {
      const images = await window.memoApi.loadImages(memoId);
      for (const bytes of images)
        showImage(new Blob([bytes], { type: "image/png" }));
    } catch {
      document.getElementById("memo-status").textContent =
        "저장된 캡처를 불러오지 못했어요.";
    }
    memo.readOnly = false;
    refreshCreatePageButton(); //ai페이지 만들기 버튼
  } catch (error) {
    memo.value = "";
    document.getElementById("memo-status").textContent = "메모를 불러오지 못했어요.";
    refreshCreatePageButton();
    console.error("메모를 불러오지 못했어요.", error);
  }
}

function saveMemo(text) {
  const memoId = activeMemoId;
  const draft = { text };
  pendingDrafts.set(memoId, draft);
  updateSaveState("저장 중…");

  const saved = saveQueue.then(() => window.memoApi.save(text, memoId));
  // 늦게 끝난 저장이 더 최신 입력의 상태를 덮지 않게 한다.
  saveQueue = saved.then(() => {
    if (pendingDrafts.get(memoId) !== draft) return;
    pendingDrafts.delete(memoId);
    if (memoId === activeMemoId) updateSaveState("저장됨");
  }, (error) => {
    if (pendingDrafts.get(memoId) === draft && memoId === activeMemoId) {
      updateSaveState("저장 실패", true);
    }
    console.error("메모를 저장하지 못했어요.", error);
  });
  return saved;
}

memo.addEventListener("input", () => {
  void saveMemo(memo.value).catch(() => {});
  refreshCreatePageButton(); //ai페이지 만들기 버튼
});

function showImage(image) {
  //이미지 붙여넣기했을때 상태를불러옴
  const previewUrl = URL.createObjectURL(image);
  const preview = document.createElement("img");
  preview.alt = "붙여놓은 캡쳐";
  preview.addEventListener("load", () => URL.revokeObjectURL(previewUrl), {
    once: true,
  });
  preview.addEventListener("error", () => URL.revokeObjectURL(previewUrl), {
    once: true,
  });

  preview.src = previewUrl;
  memoImages.append(preview);
  refreshCreatePageButton();
}

//이미지 캡쳐
memo.addEventListener("paste", async (event) => {
  //paste 붙여넣기 이벤트
  const image = Array.from(event.clipboardData?.files ?? []).find((file) =>
    file.type.startsWith("image/"),
  );
  if (!image) return;

  event.preventDefault();
  if (memo.readOnly) return;
  const memoId = activeMemoId;
  //미리보기
  const status = document.getElementById("memo-status");
  status.textContent = "";

  try {
    //Uint8Array 바이트 하나식읽음
    const saved = saveQueue.then(async () => {
      const bytes = new Uint8Array(await image.arrayBuffer());
      await window.memoApi.saveImage(bytes, memoId);
    });
    saveQueue = saved.catch(() => {});
    await saved;
  } catch {
    status.textContent = "캡처를 저장하지 못했습니다.";
    return;
  }

  if (memoId === activeMemoId) showImage(image);
});

const foldButton = document.getElementById("memo-fold");
const memoHandle = foldButton.parentElement;
let logoDrag;
memoHandle.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button") === document.getElementById("memo-hide"))
    return;
  if (event.button !== 0) return;
  logoDrag = {
    id: event.pointerId,
    x: event.screenX,
    y: event.screenY,
    moved: false,
  };
  const dragTarget = event.target.closest("button") ?? memoHandle;
  dragTarget.setPointerCapture(event.pointerId);
});

memoHandle.addEventListener("pointermove", (event) => {
  if (logoDrag?.id !== event.pointerId || (event.buttons & 1) === 0) return;
  const dx = Math.round(event.screenX - logoDrag.x);
  const dy = Math.round(event.screenY - logoDrag.y);
  // 짧은 손떨림은 클릭으로 처리한다.
  if (!logoDrag.moved && Math.hypot(dx, dy) < 5) return;
  logoDrag.moved = true;
  logoDrag.x += dx;
  logoDrag.y += dy;
  if (dx || dy) window.memoApi.move(dx, dy);
});

memoHandle.addEventListener("pointercancel", () => {
  logoDrag = undefined;
});

memoHandle.addEventListener("dblclick", (event) => {
  if (event.target.closest("button") || logoDrag?.moved) return;
  window.memoApi.toggleSize();
});

foldButton.addEventListener("click", async (event) => {
  const dragged = event.detail > 0 && logoDrag?.moved;
  logoDrag = undefined;
  if (dragged) return;
  foldButton.disabled = true;
  try {
    const folded = await window.memoApi.toggleFold();
    document.body.classList.toggle("memo-folded", folded);
    if (folded) memoListMenu.open = false;
    foldButton.setAttribute("aria-expanded", String(!folded));
    foldButton.title = folded ? "포스트잇 펼치기" : "포스트잇 접기";
    foldButton.setAttribute("aria-label", foldButton.title);
  } catch (error) {
    console.error("포스트잇 크기를 변경하지 못했어요.", error);
  } finally {
    foldButton.disabled = false;
    foldButton.focus({ preventScroll: true });
  }
});

const closeButton = document.getElementById("memo-hide");
let hidingMemo = false;
async function hideMemo() {
  if (hidingMemo) return;
  hidingMemo = true;
  const status = document.getElementById("memo-status");
  status.textContent = "";
  try {
    await saveQueue;
    if (pendingDrafts.has(activeMemoId)) {
      updateSaveState("저장 후 창을 닫을 수 있어요.", true);
      return;
    }
    await window.memoApi.hide();
  } catch {
    status.textContent = "포스트잇을 숨기지 못했어요.";
  } finally {
    hidingMemo = false;
  }
}

// 창 활성화와 동시에 처음 누른 포인터 입력으로 숨긴다.
closeButton.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  void hideMemo();
});
closeButton.addEventListener("click", (event) => {
  if (event.detail === 0) void hideMemo();
});
//탭추가// 탭을 바꾸고, +로 새 탭을 만드는 부분
function renderTabs() {
  const title = memoTitles.get(activeMemoId) || `메모 ${Math.max(0, memoIds.indexOf(activeMemoId)) + 1}`;
  const windowTitle = document.getElementById("memo-window-title");
  windowTitle.textContent = title;
  windowTitle.title = title;
  tabList.replaceChildren();
  allTabs.replaceChildren();

  memoIds.forEach((id, index) => {
    if (detachedIds.has(id)) return; //탭분리
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = memoTitles.get(id) || `메모 ${index + 1}`;
    button.title = button.textContent;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(id === activeMemoId));
    button.setAttribute("aria-controls", "memo");
    //창을 클릭해서 드래그 분리
    let dragStart = null;
    let dragged = false;
    let wasOutside = false;

    function clearPreview() {
      window.memoApi.endTabDrag();
      wasOutside = false;

      delete document.body.dataset.pullingMemo;
      delete button.dataset.pulling;
    }

    button.addEventListener("pointerdown", (event) => {
      if (id === "main" || event.button !== 0 || memo.readOnly) return;

      dragged = false;
      dragStart = { x: event.clientX, y: event.clientY };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", (event) => {
      if (!dragStart) return;
      if (!dragged && Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) < 8) return;
      dragged = true;
      button.dataset.pulling = "true";
      const outside =
        event.clientX < 0 || event.clientY < 0 ||
        event.clientX >= window.innerWidth || event.clientY >= window.innerHeight;
      // 창 경계를 넘을 때만 미리보기 열기·숨기기 신호를 보낸다.
      if (outside === wasOutside) return;

      wasOutside = outside;
      if (id === activeMemoId) {
        if (outside) document.body.dataset.pullingMemo = "true";
        else delete document.body.dataset.pullingMemo;
      }
      window.memoApi.setTabDragOutside(id, outside, button.textContent,
        id === activeMemoId ? memo.value.slice(0, 12000) : undefined);
    });
    // 마우스를 놓은 위치에서 탭 분리나 합치기를 확정한다.
    button.addEventListener("pointerup", async (event) => {
      if (!dragStart) return;

      const distance = Math.hypot(
        event.clientX - dragStart.x,
        event.clientY - dragStart.y,
      );
      dragStart = null;
      dragged = dragged || distance >= 8;
      if (!dragged) {
        clearPreview();
        return;
      }

      const outside =
        event.clientX < 0 ||
        event.clientY < 0 ||
        event.clientX >= window.innerWidth ||
        event.clientY >= window.innerHeight;

      if (!outside || memo.readOnly) {
        clearPreview();
        return;
      }

      if (detachedMemoId) {
        memo.readOnly = true;
        try {
          await saveQueue;
          if (pendingDrafts.has(id)) return;
          const result = await window.memoApi.reattachTab(id, event.screenX, event.screenY);
          if (result === "moved") {
            await removeLocalTab(id);
          } else if (!result) {
            const moved = await window.memoApi.detachTab(id, event.screenX, event.screenY);
            if (moved === true) await removeLocalTab(id);
          }
        } catch {
          document.getElementById("memo-status").textContent = "메모를 원래 창에 합치지 못했어요.";
        } finally {
          clearPreview();
          memo.readOnly = false;
        }
        return;
      }

      memo.readOnly = true;
      try {
        await saveQueue;
        if (pendingDrafts.has(id)) return;
        const moved = await window.memoApi.detachTab(id, event.screenX, event.screenY);
        if (!moved) return;

        detachedIds.add(id);
        memo.readOnly = false;
        if (activeMemoId === id) {
          await openMemo("main");
        } else {
          renderTabs();
        }
      } catch {
        document.getElementById("memo-status").textContent =
          "메모를 별도 창으로 분리하지 못했어요.";
      } finally {
        clearPreview();
        memo.readOnly = false;
      }
    });

    button.addEventListener("lostpointercapture", () => {
      if (!dragStart) return;
      dragStart = null;
      dragged = false;
      clearPreview();
    });

    button.addEventListener("click", (event) => {
      if (event.detail === 0 || !dragged) void openMemo(id);
      dragged = false;
    });

    const tab = document.createElement("div");
    tab.className = "memo-tab";
    tab.dataset.selected = String(id === activeMemoId);
    tab.setAttribute("role", "presentation");
    tab.append(button);
    if (id === activeMemoId) {
      const rename = document.createElement("button");
      rename.type = "button";
      rename.className = "memo-tab-rename";
      rename.textContent = "✎";
      rename.title = "메모 제목 변경";
      rename.setAttribute("aria-label", rename.title);
      rename.addEventListener("click", () =>
        openRenameDialog(id, button.textContent),
      );
      tab.append(rename);
    }

    if (id !== "main") {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "memo-tab-delete";
      remove.textContent = "×";
      remove.title = button.textContent + " 삭제";
      remove.setAttribute("aria-label", remove.title);
      remove.addEventListener(
        "click",
        () => void deleteMemoTab(id, button.textContent),
      );
      tab.append(remove);
    }

    tabList.append(tab);

    const listButton = document.createElement("button");
    listButton.type = "button";
    listButton.textContent = button.textContent;
    if (id === activeMemoId) listButton.setAttribute("aria-current", "true");
    listButton.addEventListener("click", () => {
      memoListMenu.open = false;
      memoListMenu.querySelector("summary").focus();
      void openMemo(id);
    });
    allTabs.append(listButton);
  });
}

const renameDialog = document.getElementById("memo-rename-dialog");
const renameInput = document.getElementById("memo-rename-title");
const renameForm = renameDialog.querySelector("form");
const renameSave = renameForm.querySelector('button[type="submit"]');
const renameError = document.getElementById("memo-rename-error");
let renamingId;

function openRenameDialog(id, title) {
  if (memo.readOnly || renameDialog.open) return;
  renamingId = id;
  renameInput.value = title;
  renameError.textContent = "";
  renameDialog.showModal();
  renameInput.select();
}

renameForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (renameSave.disabled) return;
  const title = renameInput.value.trim();
  if (!title) {
    renameError.textContent = "제목을 입력해 주세요.";
    return;
  }

  const id = renamingId;
  renameSave.disabled = true;
  renameError.textContent = "";
  try {
    await window.memoApi.renameTab(id, title);
    memoTitles.set(id, title);
    renameDialog.close();
    renderTabs();
    tabList.querySelector(".memo-tab-rename")?.focus();
  } catch {
    renameError.textContent = "제목을 저장하지 못했어요.";
  } finally {
    renameSave.disabled = false;
  }
});

document.getElementById("memo-rename-cancel").addEventListener("click", () => {
  if (!renameSave.disabled) renameDialog.close();
});
renameDialog.addEventListener("cancel", (event) => {
  if (renameSave.disabled) event.preventDefault();
});

async function deleteMemoTab(id, label) {
  if (
    memo.readOnly ||
    addTabButton.disabled ||
    !window.confirm(label + "을(를) 삭제할까요?")
  )
    return;

  const status = document.getElementById("memo-status");
  status.textContent = "";
  addTabButton.disabled = true;
  memo.readOnly = true;
  try {
    await saveQueue;
    await window.memoApi.deleteTab(id);
    await removeLocalTab(id);
  } catch {
    status.textContent = "메모를 삭제하지 못했어요.";
  } finally {
    memo.readOnly = false;
    addTabButton.disabled = false;
  }
}

async function removeLocalTab(id) {
  const index = memoIds.indexOf(id);
  memoIds = memoIds.filter((memoId) => memoId !== id);
  memoTitles.delete(id);
  if (activeMemoId === id && memoIds.length > 0) {
    activeMemoId = memoIds[Math.max(0, index - 1)];
    await loadMemo();
  }
  renderTabs();
}

async function openMemo(id) {
  if (memo.readOnly || id === activeMemoId) return;

  memo.readOnly = true;
  await saveQueue;
  if (pendingDrafts.has(activeMemoId)) {
    memo.readOnly = false;
    updateSaveState("저장 후 탭을 바꿀 수 있어요.", true);
    return;
  }

  activeMemoId = id;
  document.getElementById("memo-status").textContent = "";
  renderTabs();
  await loadMemo();
}
addTabButton.addEventListener("click", async () => {
  addTabButton.disabled = true;

  try {
    await saveQueue;
    if (pendingDrafts.has(activeMemoId)) {
      updateSaveState("저장 후 새 메모를 만들 수 있어요.", true);
      return;
    }

    const id = await window.memoApi.createTab();
    memoIds.push(id);
    renderTabs();
    await openMemo(id);
  } catch (error) {
    console.error(error);
    document.querySelector("#memo-status").textContent = "새 메모를 만들지 못했어요.";
  } finally {
    addTabButton.disabled = false;
  }
});

const loaded = loadMemo();
//탭목록 불러오기
window.memoApi.loadTabs().then((tabs) => {
  const visibleTabs = detachedMemoId
    ? tabs.filter(({ id }) => id === detachedMemoId)
    : tabs;

  memoIds = visibleTabs.map(({ id }) => id);
  for (const { id, title } of visibleTabs) {
    memoTitles.set(id, title);
  }

  renderTabs();
  addTabButton.disabled = false;
});

window.memoApi.onAppend(async (text) => {
  await loaded;
  if (memo.readOnly) throw new Error("메모를 아직 불러오지 못했어요.");
  memo.value = memo.value.trim() ? memo.value.trimEnd() + "\n\n" + text : text;
  await saveMemo(memo.value);
});
