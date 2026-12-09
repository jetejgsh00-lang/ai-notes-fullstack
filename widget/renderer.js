//메모불러오기, 자동 저장연결
const memo = document.getElementById("memo");

//메모나 캡쳐가있을때 AI로 페이지만듬
const memoImages = document.getElementById("memo-images");
//저장된 배치를 읽어서 문단, 캡처를 순서대로 보여줌
const capturePreviews = new Map();
let imageLayout = [];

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
  const hasImages = capturePreviews.size > 0;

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
let memoIds = [];

//분리 창이 전달받은 메모 ID로 시작
const detachedMemoId = new URLSearchParams(window.location.search).get(
  "memoId",
);
let activeMemoId = detachedMemoId;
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
    //탭을 바꿀때 이전 탭의 캡처와 위치를 비움
    capturePreviews.clear();
    imageLayout = [];

    memoImages.replaceChildren();

    memo.value = await window.memoApi.load(memoId);
    updateSaveState("자동 저장");
    try {
      imageLayout = await window.memoApi.loadImageLayout(memoId);
      const images = await window.memoApi.loadImages(memoId);
      const imageIds = new Set(images.map(({ id }) => id));
      imageLayout = imageLayout.filter(({ imageId }) => imageIds.has(imageId));
      for (const { id, bytes } of images)
        showImage(new Blob([bytes], { type: "image/png" }), id);
    } catch {
      document.getElementById("memo-status").textContent =
        "저장된 캡처를 불러오지 못했어요.";
    }
    memo.readOnly = false;
    renderMemoLayout();
    refreshCreatePageButton(); //ai페이지 만들기 버튼
  } catch (error) {
    memo.value = "";
    document.getElementById("memo-status").textContent =
      "메모를 불러오지 못했어요.";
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
  saveQueue = saved.then(
    () => {
      if (pendingDrafts.get(memoId) !== draft) return;
      pendingDrafts.delete(memoId);
      if (memoId === activeMemoId) updateSaveState("저장됨");
    },
    (error) => {
      if (pendingDrafts.get(memoId) === draft && memoId === activeMemoId) {
        updateSaveState("저장 실패", true);
      }
      console.error("메모를 저장하지 못했어요.", error);
    },
  );
  return saved;
}

memo.addEventListener("input", () => {
  void saveMemo(memo.value).catch(() => {});
  refreshCreatePageButton(); //ai페이지 만들기 버튼
});
//메모를 문단으로 나누고, 캡쳐가 들어가는 위치를 계산
function buildMemoLayout(text, images, layout) {
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  //문단 배열나누기 replace: 그데로 , split: 문단 나누기
  const positions = new Map(
    layout.map(({ imageId, afterParagraph }) => [imageId, afterParagraph]),
  );

  return Array.from({ length: paragraphs.length + 1 }, (_, index) => ({
    //각 문단과 그아래에 놓을 캡처를 한묶음으로 함
    afterParagraph: index,
    text: index === 0 ? "" : paragraphs[index - 1],
    images: images.filter(({ id }) => {
      //지금자리에 들어갈 캡처만 고름
      const position = positions.get(id) ?? paragraphs.length;
      return Math.min(position, paragraphs.length) === index;
    }),
  }));
}
//저장된 배치를 읽어 보여줌
function renderMemoLayout() {
  memoImages.replaceChildren();

  const images = Array.from(capturePreviews, ([id, preview]) => ({
    id,
    preview,
  }));
  const groups = buildMemoLayout(memo.value, images, imageLayout);

  for (const group of groups) {
    const section = document.createElement("div"); //문단 캡처를 묶음
    section.dataset.afterParagraph = String(group.afterParagraph);

    //각문단 묶음의 맨 아래에 캡처를 놓을 자리를 만듬
    const dropZone = document.createElement("div");
    dropZone.className = "memo-capture-drop";
    dropZone.addEventListener("dragover", (event) => {
      if (!event.dataTransfer.types.includes("application/x-memo-capture"))
        return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      dropZone.classList.add("is-active");
    });
    dropZone.addEventListener("dragleave", () => {
      dropZone.classList.remove("is-active");
    });
    dropZone.addEventListener("drop", (event) => {
      event.preventDefault();
      dropZone.classList.remove("is-active"); //css이름이바뀜

      const imageId = event.dataTransfer.getData("application/x-memo-capture");
      if (capturePreviews.has(imageId)) {
        void moveCapture(imageId, group.afterParagraph);
      }
    });

    if (group.afterParagraph > 0) {
      const paragraph = document.createElement("textarea");
      paragraph.className = "memo-paragraph";
      paragraph.value = group.text;
      paragraph.rows = 1;
      paragraph.readOnly = memo.readOnly;
      paragraph.placeholder = "메모를 적어 보세요";
      paragraph.setAttribute("aria-label", `문단 ${group.afterParagraph}`);

      paragraph.addEventListener("input", () => {
        if (memo.readOnly) return;
        // 화면의 문단을 합쳐 기존 메모 형식으로 저장한다.
        const inputs = memoImages.querySelectorAll(".memo-paragraph");
        memo.value = Array.from(inputs, (input) => input.value).join("\n\n");
        void saveMemo(memo.value).catch(() => {});
        refreshCreatePageButton();
      });
      paragraph.addEventListener("keydown", (event) => {
        if (!deleteBlankParagraph(event, paragraph, group.afterParagraph)) {
          splitMemoParagraph(event, paragraph, group.afterParagraph);
        }
      });
      paragraph.addEventListener("paste", (event) => {
        void handleImagePaste(event, group.afterParagraph);
      });

      section.append(paragraph);
    }

    for (const { preview } of group.images) {
      section.append(preview);
    }

    section.append(dropZone);
    memoImages.append(section);
  }
}
//저장함수
let movingCapture = false;

function splitMemoParagraph(event, paragraph, number) {
  if (
    event.key !== "Enter" ||
    event.shiftKey ||
    event.isComposing ||
    event.keyCode === 229 ||
    memo.readOnly ||
    movingCapture
  )
    return;
  event.preventDefault();

  const index = number - 1;
  const paragraphs = readMemoParagraphs();
  paragraphs.splice(
    index,
    1,
    paragraph.value.slice(0, paragraph.selectionStart),
    paragraph.value.slice(paragraph.selectionEnd),
  );
  applyParagraphChange(paragraphs, number, 1);
  focusMemoParagraph(index + 1);
}

function deleteBlankParagraph(event, paragraph, number) {
  if (!isDeleteKey(event) || memo.readOnly || movingCapture || paragraph.value.trim()) {
    return false;
  }

  const paragraphs = readMemoParagraphs();
  if (paragraphs.length === 1) return deleteEmptyMemo(event);

  event.preventDefault();
  const index = number - 1;
  paragraphs.splice(index, 1);
  applyParagraphChange(paragraphs, number, -1);
  const previous = event.key === "Backspace" && index > 0;
  focusMemoParagraph(previous ? index - 1 : Math.min(index, paragraphs.length - 1), previous);
  return true;
}

function readMemoParagraphs() {
  return Array.from(memoImages.querySelectorAll(".memo-paragraph"), (input) => input.value);
}

function focusMemoParagraph(index, atEnd = false) {
  const paragraph = memoImages.querySelectorAll(".memo-paragraph")[index];
  if (!paragraph) return;
  paragraph.focus();
  const caret = atEnd ? paragraph.value.length : 0;
  paragraph.setSelectionRange(caret, caret);
}

function applyParagraphChange(paragraphs, number, offset) {
  const memoId = activeMemoId;
  memo.value = paragraphs.join("\n\n");

  // 문단 수가 바뀌면 뒤에 있는 캡처 위치도 함께 옮긴다.
  const previousLayout = imageLayout;
  const layout = previousLayout.map((item) =>
    item.afterParagraph >= number
      ? { ...item, afterParagraph: item.afterParagraph + offset }
      : item,
  );
  imageLayout = layout;

  const saved = saveMemo(memo.value);
  if (layout.some((item, i) => item !== previousLayout[i])) {
    saveQueue = saved.then(() => window.memoApi.saveImageLayout(memoId, layout)).catch(() => {
      if (memoId === activeMemoId) {
        document.getElementById("memo-status").textContent =
          "캡처 위치를 저장하지 못했어요.";
      }
    });
  } else {
    void saved.catch(() => {});
  }

  renderMemoLayout();
  refreshCreatePageButton();
}

async function moveCapture(imageId, afterParagraph) {
  if (memo.readOnly || movingCapture) return;

  const memoId = activeMemoId;
  const nextLayout = [
    ...imageLayout.filter((item) => item.imageId !== imageId),
    { imageId, afterParagraph },
  ];

  movingCapture = true;
  try {
    const saved = saveQueue.then(() =>
      window.memoApi.saveImageLayout(memoId, nextLayout),
    );
    saveQueue = saved.catch(() => {});
    await saved;

    if (activeMemoId === memoId) {
      imageLayout = nextLayout;
      renderMemoLayout();
    }
  } catch {
    document.getElementById("memo-status").textContent =
      "캡처 위치를 저장하지 못했습니다.";
  } finally {
    movingCapture = false;
  }
}

function isDeleteKey(event) {
  return !event.isComposing && !event.repeat &&
    !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
    (event.key === "Backspace" || event.key === "Delete");
}

function deleteEmptyMemo(event) {
  // 빈 문단 하나가 아니라 현재 메모 전체가 비어 있어야 한다.
  if (!isDeleteKey(event) || memo.readOnly || !activeMemoId ||
      memo.value.trim() || capturePreviews.size) return false;
  event.preventDefault();
  const title = document.getElementById("memo-window-title").textContent;
  void deleteMemoTab(activeMemoId, title, true);
  return true;
}

memo.addEventListener("keydown", deleteEmptyMemo);

async function deleteCapture(imageId) {
  if (memo.readOnly || movingCapture) return;

  const memoId = activeMemoId;
  const nextLayout = imageLayout.filter((item) => item.imageId !== imageId);
  movingCapture = true;
  try {
    const saved = saveQueue.then(async () => {
      await window.memoApi.deleteImage(memoId, imageId);
      if (activeMemoId === memoId) {
        capturePreviews.delete(imageId);
        imageLayout = nextLayout;
        renderMemoLayout();
        refreshCreatePageButton();
        memoImages.querySelector(".memo-paragraph")?.focus();
      }
      await window.memoApi.saveImageLayout(memoId, nextLayout);
    });
    saveQueue = saved.catch(() => {});
    await saved;
  } catch {
    document.getElementById("memo-status").textContent =
      capturePreviews.has(imageId) ? "캡처를 삭제하지 못했어요." : "캡처 배치를 저장하지 못했어요.";
  } finally {
    movingCapture = false;
  }
}

function showImage(image, imageId) {
  //이미지 붙여넣기했을때 상태를불러옴
  const previewUrl = URL.createObjectURL(image);
  const preview = document.createElement("img");
  preview.dataset.imageId = imageId;
  preview.tabIndex = 0;
  preview.title = "선택 후 Delete 또는 Backspace로 삭제";
  preview.addEventListener("click", () => preview.focus());
  preview.addEventListener("keydown", (event) => {
    if (!isDeleteKey(event) || memo.readOnly) return;
    event.preventDefault();
    void deleteCapture(imageId);
  });
  //캡처를 끌어서 문단위, 아래에 놓고 바뀐위치저장
  preview.draggable = true;
  preview.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("application/x-memo-capture", imageId);
    event.dataTransfer.effectAllowed = "move"; //effectAllowed허용동작
  });

  preview.alt = "붙여놓은 캡쳐";
  preview.addEventListener("load", () => URL.revokeObjectURL(previewUrl), {
    once: true,
  });
  preview.addEventListener("error", () => URL.revokeObjectURL(previewUrl), {
    once: true,
  });

  preview.src = previewUrl;
  capturePreviews.set(imageId, preview);
  renderMemoLayout();
  refreshCreatePageButton();
}

//이미지 캡쳐
//새 문단에서 Ctrl+V로 캡처를 붙여넣고, 기존 입력칸은 화면에서 숨김
async function handleImagePaste(event, afterParagraph) {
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

  let imageId;

  try {
    //Uint8Array 바이트 하나식읽음
    const saved = saveQueue.then(async () => {
      const bytes = new Uint8Array(await image.arrayBuffer());
      return window.memoApi.saveImage(bytes, memoId);
    });
    saveQueue = saved.catch(() => {});
    imageId = await saved;
  } catch {
    status.textContent = "캡처를 저장하지 못했습니다.";
    return;
  }

  if (memoId === activeMemoId) {
    showImage(image, imageId); // 이미지id를 같게해줌
    await moveCapture(imageId, afterParagraph);
  }
}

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
  const title = activeMemoId
    ? memoTitles.get(activeMemoId) || `메모 ${memoIds.indexOf(activeMemoId) + 1}`
    : "포스트잇";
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
      if (event.button !== 0 || memo.readOnly) return;

      dragged = false;
      dragStart = { x: event.clientX, y: event.clientY };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", (event) => {
      if (!dragStart) return;
      if (
        !dragged &&
        Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y) < 8
      )
        return;
      dragged = true;
      button.dataset.pulling = "true";
      const outside =
        event.clientX < 0 ||
        event.clientY < 0 ||
        event.clientX >= window.innerWidth ||
        event.clientY >= window.innerHeight;
      // 창 경계를 넘을 때만 미리보기 열기·숨기기 신호를 보낸다.
      if (outside === wasOutside) return;

      wasOutside = outside;
      if (id === activeMemoId) {
        if (outside) document.body.dataset.pullingMemo = "true";
        else delete document.body.dataset.pullingMemo;
      }
      window.memoApi.setTabDragOutside(
        id,
        outside,
        button.textContent,
        id === activeMemoId ? memo.value.slice(0, 12000) : undefined,
      );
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
          const result = await window.memoApi.reattachTab(
            id,
            event.screenX,
            event.screenY,
          );
          if (result === "moved") {
            await removeLocalTab(id);
          } else if (!result) {
            const moved = await window.memoApi.detachTab(
              id,
              event.screenX,
              event.screenY,
            );
            if (moved === true) await removeLocalTab(id);
          }
        } catch {
          document.getElementById("memo-status").textContent =
            "메모를 원래 창에 합치지 못했어요.";
        } finally {
          clearPreview();
          memo.readOnly = false;
          renderMemoLayout();
        }
        return;
      }

      memo.readOnly = true;
      try {
        await saveQueue;
        if (pendingDrafts.has(id)) return;
        const moved = await window.memoApi.detachTab(
          id,
          event.screenX,
          event.screenY,
        );
        if (!moved) return;

        detachedIds.add(id);
        memo.readOnly = false;
        if (activeMemoId === id) {
          await selectRemainingMemo(id);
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

async function deleteMemoTab(id, label, fromKeyboard = false) {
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
    pendingDrafts.delete(id);
    await removeLocalTab(id);
    if (fromKeyboard) memoImages.querySelector(".memo-paragraph")?.focus();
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
  if (activeMemoId === id) {
    await selectRemainingMemo(id, index);
  } else {
    renderTabs();
  }
}

// 마지막 메모를 삭제하거나 분리하면 기본 창에 새 빈 메모를 준비한다.
async function selectRemainingMemo(previousId, index = 0) {
  memo.readOnly = true;
  const visibleIds = memoIds.filter((id) => id !== previousId && !detachedIds.has(id));
  let nextId = visibleIds[Math.max(0, Math.min(index - 1, visibleIds.length - 1))];
  if (!nextId && !detachedMemoId) {
    try {
      nextId = await window.memoApi.createTab();
      memoIds.push(nextId);
    } catch {
      document.getElementById("memo-status").textContent =
        "새 메모를 만들지 못했어요. + 버튼으로 다시 시도해 주세요.";
    }
  }
  activeMemoId = nextId ?? null;
  renderTabs();
  if (activeMemoId) {
    await loadMemo();
  } else {
    memo.value = "";
    memo.readOnly = false;
    capturePreviews.clear();
    imageLayout = [];
    memoImages.replaceChildren();
    updateSaveState("");
    refreshCreatePageButton();
  }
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
    document.querySelector("#memo-status").textContent =
      "새 메모를 만들지 못했어요.";
  } finally {
    addTabButton.disabled = false;
  }
});

const loaded = window.memoApi.loadTabs().then(async (tabs) => {
  const visibleTabs = detachedMemoId
    ? tabs.filter(({ id }) => id === detachedMemoId)
    : tabs;

  memoIds = visibleTabs.map(({ id }) => id);
  for (const { id, title } of visibleTabs) {
    memoTitles.set(id, title);
  }

  activeMemoId = memoIds[0] ?? null;
  if (activeMemoId) {
    renderTabs();
    await loadMemo();
  } else {
    await selectRemainingMemo(null);
  }
  addTabButton.disabled = false;
}).catch(() => {
  document.getElementById("memo-status").textContent = "메모 목록을 불러오지 못했어요.";
});

window.memoApi.onAppend(async (text) => {
  await loaded;
  if (memo.readOnly || !activeMemoId) throw new Error("메모를 아직 불러오지 못했어요.");
  memo.value = memo.value.trim() ? memo.value.trimEnd() + "\n\n" + text : text;
  renderMemoLayout();
  refreshCreatePageButton();
  await saveMemo(memo.value);
});

//메모장저장을 마친지 확인
let accountSwitchLock = null;

window.memoApi.onPrepareAccountSwitch(async (requestId) => {
  if (accountSwitchLock || memo.readOnly || openingAiPage) {
    window.memoApi.replyAccountSwitch(requestId, false);
    return;
  }

  // 이전 계정의 저장이 끝날때까지 새입력을 받지않음
  accountSwitchLock = requestId;
  document.querySelector('.memo-tabs').inert = true;
  memo.readOnly = true;
  renderMemoLayout();
  refreshCreatePageButton();

  await saveQueue;
  if (accountSwitchLock !== requestId) return;

  window.memoApi.replyAccountSwitch(requestId, pendingDrafts.size === 0);
});

window.memoApi.onCancelAccountSwitch(() => {
  if (!accountSwitchLock) return;

  accountSwitchLock = null;
  document.querySelector('.memo-tabs').inert = false;
  memo.readOnly = false;
  renderMemoLayout();
  refreshCreatePageButton();
});
