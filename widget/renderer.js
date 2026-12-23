// 현재 테마를 읽고 열린 메모 창의 색을 즉시 갱신한다.
function applyMemoTheme(theme) {
  if (["light", "dark", "paper", "gray"].includes(theme)) {
    document.documentElement.dataset.memoTheme = theme;
  }
}
let themeReceived = false;
window.memoApi.onThemeChange((theme) => {
  themeReceived = true;
  applyMemoTheme(theme);
});
window.memoApi
  .getTheme()
  .then((theme) => {
    if (!themeReceived) applyMemoTheme(theme);
  })
  .catch(() => {});

//메모불러오기, 자동 저장연결
const memo = document.getElementById("memo");

//메모나 캡쳐가있을때 AI로 페이지만듬
const memoImages = document.getElementById("memo-images");
let memoFormatting = [];
//저장된 배치를 읽어서 문단, 캡처를 순서대로 보여줌
const capturePreviews = new Map();
const captureSources = new WeakMap();
let imageLayout = [];

const createPageButton = document.getElementById("memo-create-page");

let openingAiPage = false;
createPageButton.addEventListener("click", async () => {
  if (memo.readOnly || openingAiPage) return;
  const status = document.getElementById("memo-status");
  const memoId = activeMemoId;
  const text = memo.value;
  const layout = pinnedMemoImageLayout(
    text.replace(/\r\n/g, "\n").split(/\n[ \t]*\n/).length,
  );
  status.textContent = "";
  openingAiPage = true;
  refreshCreatePageButton();

  try {
    await saveQueue;
    await window.memoApi.openAiPage(text, memoId, layout);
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
// 새 메모를 만들거나 기존 탭을 선택해 본문을 불러온다.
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

// 계정과 탭을 전환하는 동안 본문 입력도 잠근다.
function setMemoReadOnly(readOnly) {
  memo.readOnly = readOnly;
  memoImages.contentEditable = readOnly ? "false" : "plaintext-only";
  memoImages.setAttribute("aria-readonly", String(readOnly));
}

// 선택한 탭의 본문과 캡처, 저장된 서식을 편집 화면에 복원한다.
async function loadMemo() {
  setMemoReadOnly(true);

  try {
    const memoId = activeMemoId;
    //탭을 바꿀때 이전 탭의 캡처와 위치를 비움
    capturePreviews.clear();
    imageLayout = [];

    memoImages.replaceChildren();

    const { text, formatting } = await window.memoApi.load(memoId);
    memo.value = text;
    memoFormatting = Array.isArray(formatting)
      ? formatting.filter(
          (item) =>
            Number.isInteger(item?.index) &&
            memoTextParagraphs(text)[item.index] === item.text &&
            Array.isArray(item.ranges),
        )
      : [];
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
    setMemoReadOnly(false);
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

// 연속 입력 중에도 저장 요청을 순서대로 처리한다.
function saveMemo(text) {
  const memoId = activeMemoId;
  const draft = { text };
  pendingDrafts.set(memoId, draft);
  updateSaveState("저장 중…");

  const formatting = memoFormatting;
  const saved = saveQueue.then(() =>
    window.memoApi.save(text, memoId, formatting),
  );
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
  // 본문 DOM을 다시 만들어도 읽던 위치를 유지한다.
  const scrollTop = memoImages.scrollTop;
  hideMemoMenu();
  memoImages.replaceChildren();
  memoImages.contentEditable = memo.readOnly ? "false" : "plaintext-only";

  const images = Array.from(capturePreviews, ([id, preview]) => ({
    id,
    preview,
  }));
  const groups = buildMemoLayout(memo.value, images, imageLayout);

  const last = groups.at(-1);
  if (last.text || last.images.length) {
    groups.push({
      afterParagraph: groups.length,
      text: "",
      images: [],
      trailing: true,
    });
  }

  for (const group of groups) {
    const section = document.createElement("div"); //문단 캡처를 묶음
    section.className = "memo-paragraph-group";
    section.dataset.afterParagraph = String(group.afterParagraph);

    //각문단 묶음의 맨 아래에 캡처를 놓을 자리를 만듬
    const dropZone = document.createElement("div");
    dropZone.className = "memo-capture-drop";
    dropZone.contentEditable = "false";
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
        event.stopPropagation();
        stopMemoDragScroll();
        void moveCapture(imageId, group.afterParagraph);
      }
    });

    if (group.afterParagraph > 0) {
      const paragraph = document.createElement("div");
      paragraph.className = "memo-paragraph";
      paragraph.dataset.index = String(group.afterParagraph - 1);
      if (group.trailing) paragraph.dataset.trailing = "";
      paintMemoParagraph(paragraph, group.text);
      if (!group.text) paragraph.append(document.createElement("br"));

      if (group === groups.at(-1))
        paragraph.dataset.placeholder = "메모를 적어 보세요";
      section.append(paragraph);
    }

    for (const { preview } of group.images) {
      preview.contentEditable = "false";
      section.append(preview);
    }

    section.append(dropZone);
    memoImages.append(section);
  }
  memoImages.scrollTop = scrollTop;
}
//저장함수
let movingCapture = false;

const memoUndoHistory = new Map();
let editorInputCaret;

// 텍스트와 캡처 위치를 메모별로 보관하고 빠른 연속 입력은 한 번에 되돌린다.
function rememberMemoChange(
  kind,
  caret = memoSelection()?.start,
  imageChange = {},
) {
  if (!activeMemoId) return;
  const history = memoUndoHistory.get(activeMemoId) ?? {
    entries: [],
    kind: "",
    time: 0,
  };
  const time = Date.now();
  const grouped =
    (kind === "type" || kind === "delete") &&
    history.kind === kind &&
    time - history.time < 650;
  if (!grouped) {
    history.entries.push({
      text: memo.value,
      layout: pinnedMemoImageLayout(memoTextParagraphs(memo.value).length),
      formatting: memoFormatting,
      caret,
      ...imageChange,
    });
    if (history.entries.length > 80) history.entries.shift();
  }
  history.kind = kind;
  history.time = time;
  memoUndoHistory.set(activeMemoId, history);
}

function sameMemoLayout(a, b) {
  return (
    a.length === b.length &&
    a.every(
      (item, index) =>
        item.imageId === b[index].imageId &&
        item.afterParagraph === b[index].afterParagraph,
    )
  );
}

// 저장을 시작한 탭의 번호를 기억해 다른 탭의 메모와 섞이지 않게 한다.
function persistMemoContent(text, layout) {
  const memoId = activeMemoId;
  const previousLayout = imageLayout;
  memo.value = text;
  imageLayout = layout;
  const saved = saveMemo(text);
  if (!sameMemoLayout(previousLayout, layout)) {
    saveQueue = saved
      .then(() => window.memoApi.saveImageLayout(memoId, layout))
      .catch(() => {
        if (memoId === activeMemoId) {
          document.getElementById("memo-status").textContent =
            "캡처 위치를 저장하지 못했어요.";
        }
      });
  } else {
    void saved.catch(() => {});
  }
}

// 글, 이미지 배치, 붙여넣기와 삭제를 같은 기록에서 되돌린다.
async function undoMemoEdit() {
  if (memo.readOnly || movingCapture) return;
  const memoId = activeMemoId;
  const history = memoUndoHistory.get(memoId);
  const entry = history?.entries.at(-1);
  if (!entry) return;

  if (entry.deletedImage) {
    const { id, source } = entry.deletedImage;
    movingCapture = true;
    try {
      const saved = saveQueue.then(async () => {
        const bytes = new Uint8Array(await source.arrayBuffer());
        return window.memoApi.saveImage(bytes, memoId);
      });
      saveQueue = saved.catch(() => {});
      const restoredId = await saved;
      // 복원 파일의 새 ID를 이전 배치와 붙여넣기 기록에도 연결한다.
      for (const item of history.entries) {
        item.layout = item.layout.map((capture) =>
          capture.imageId === id
            ? { ...capture, imageId: restoredId }
            : capture,
        );
        if (item.addedImageId === id) item.addedImageId = restoredId;
      }
      if (memoId !== activeMemoId) {
        history.entries.pop();
        return;
      }
      showImage(source, restoredId, false);
    } catch {
      if (memoId === activeMemoId) {
        document.getElementById("memo-status").textContent =
          "삭제한 이미지를 되돌리지 못했어요.";
      }
      return;
    } finally {
      movingCapture = false;
    }
  }

  if (entry.addedImageId && capturePreviews.has(entry.addedImageId)) {
    movingCapture = true;
    try {
      const saved = saveQueue.then(() =>
        window.memoApi.deleteImage(memoId, entry.addedImageId),
      );
      saveQueue = saved.catch(() => {});
      await saved;
    } catch {
      if (memoId === activeMemoId) {
        document.getElementById("memo-status").textContent =
          "이미지 추가를 되돌리지 못했어요.";
      }
      return;
    } finally {
      movingCapture = false;
    }
    if (memoId !== activeMemoId) {
      history.entries.pop();
      return;
    }
    capturePreviews.delete(entry.addedImageId);
  }

  history.entries.pop();
  history.kind = "";
  const restored = entry.layout.filter(({ imageId }) =>
    capturePreviews.has(imageId),
  );
  const restoredIds = new Set(restored.map(({ imageId }) => imageId));
  const laterImages = imageLayout.filter(
    ({ imageId }) => capturePreviews.has(imageId) && !restoredIds.has(imageId),
  );
  memoFormatting = entry.formatting;
  persistMemoContent(entry.text, [...restored, ...laterImages]);
  renderMemoLayout();
  refreshCreatePageButton();
  focusMemoParagraph(
    Math.min(entry.caret?.index ?? 0, memoParagraphs().length - 1),
    entry.caret?.offset ?? 0,
    false,
  );
}

// 본문이나 캡처 위치가 바뀌었을 때만 실행 취소 기록을 남긴다.
function commitMemoChange(paragraphs, layout, kind, caret, render = true) {
  const text = paragraphs.join("\n\n");
  if (text !== memo.value || !sameMemoLayout(layout, imageLayout)) {
    rememberMemoChange(kind, caret);
    memoFormatting = reconcileMemoFormatting(
      memoFormatting,
      memoTextParagraphs(memo.value),
      paragraphs,
    );
    persistMemoContent(text, layout);
  }
  if (render) renderMemoLayout();
  refreshCreatePageButton();
}

const memoMenu = document.createElement("div");
memoMenu.className = "memo-editor-menu";
memoMenu.hidden = true;
memoMenu.setAttribute("role", "group");
document.body.append(memoMenu);

const memoBlockOptions = [
  ["text", "본문"],
  ["heading", "제목"],
  ["subheading", "소제목"],
  ["quote", "인용"],
  ["code", "코드"],
  ["bullet", "글머리표"],
  ["numbered", "번호 목록"],
];
const memoSizes = [14, 16, 20, 24, 32];
const memoColors = ["default", "red", "blue", "green", "purple"];

// 저장된 메모에서 빈 줄을 기준으로 편집할 문단을 나눈다.
function memoTextParagraphs(text) {
  return text.replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
}

// 문단이 이동하면 서식도 따라가고, 같은 문단의 글자 변경은 범위를 보정한다.
function reconcileMemoFormatting(records, previous, next) {
  const used = new Set();
  return records.flatMap((item) => {
    let index = item.index;
    const editingEmptyBlock =
      item.text === "" && previous.length === next.length && next[index];
    if (!editingEmptyBlock && (next[index] !== item.text || used.has(index))) {
      index = next.findIndex((text, i) => text === item.text && !used.has(i));
    }
    if (index < 0 && previous.length === next.length && !used.has(item.index)) {
      index = item.index;
    }
    if (
      index < 0 ||
      typeof next[index] !== "string" ||
      (!next[index] && !item.kind)
    )
      return [];
    used.add(index);
    const text = next[index];
    if (text === item.text) return [{ ...item, index }];

    let prefix = 0;
    while (
      prefix < Math.min(text.length, item.text.length) &&
      text[prefix] === item.text[prefix]
    )
      prefix++;
    let suffix = 0;
    while (
      suffix < Math.min(text.length, item.text.length) - prefix &&
      text[text.length - 1 - suffix] ===
        item.text[item.text.length - 1 - suffix]
    )
      suffix++;
    const oldEnd = item.text.length - suffix;
    const newEnd = text.length - suffix;
    const ranges = item.ranges.flatMap((range) => {
      if (range.end <= prefix) return [range];
      if (range.start >= oldEnd) {
        const delta = newEnd - oldEnd;
        return [
          { ...range, start: range.start + delta, end: range.end + delta },
        ];
      }
      const start = Math.min(range.start, prefix);
      const end = range.end > oldEnd ? range.end + newEnd - oldEnd : newEnd;
      return end > start ? [{ ...range, start, end }] : [];
    });
    return [{ ...item, index, text, ranges }];
  });
}

// 문단 안에서 서식이 적용된 글자 구간을 나눠 그린다.
function paintMemoParagraph(paragraph, text) {
  const format = memoFormatting.find(
    (item) =>
      item.index === Number(paragraph.dataset.index) && item.text === text,
  );
  if (!format) {
    paragraph.textContent = text;
    return;
  }
  if (memoBlockOptions.some(([kind]) => kind === format.kind)) {
    paragraph.dataset.blockKind = format.kind;
  }
  const ranges = format.ranges.filter(
    (range) =>
      Number.isInteger(range?.start) &&
      Number.isInteger(range?.end) &&
      range.start >= 0 &&
      range.end <= text.length &&
      range.start < range.end,
  );
  const breaks = [
    ...new Set([
      0,
      text.length,
      ...ranges.flatMap(({ start, end }) => [start, end]),
    ]),
  ].sort((a, b) => a - b);
  breaks.slice(0, -1).forEach((start, index) => {
    const end = breaks[index + 1];
    const styles = Object.assign(
      {},
      ...ranges.filter((range) => range.start <= start && range.end >= end),
    );
    const span = document.createElement("span");
    if (memoSizes.includes(styles.size))
      span.dataset.memoSize = String(styles.size);
    if (memoColors.includes(styles.color))
      span.dataset.memoColor = styles.color;
    if (styles.bold === true) span.dataset.memoBold = "";
    span.textContent = text.slice(start, end);
    paragraph.append(span);
  });
}

function hideMemoMenu() {
  memoMenu.hidden = true;
}

function showMemoMenu(label, rect, choices) {
  memoMenu.replaceChildren();
  memoMenu.setAttribute("aria-label", label);
  for (const [title, action] of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("click", action);
    memoMenu.append(button);
  }
  memoMenu.hidden = false;
  const { offsetWidth, offsetHeight } = memoMenu;
  memoMenu.style.left =
    Math.max(4, Math.min(rect.left, innerWidth - offsetWidth - 4)) + "px";
  memoMenu.style.top =
    Math.max(
      4,
      rect.bottom + offsetHeight + 8 > innerHeight
        ? rect.top - offsetHeight - 4
        : rect.bottom + 4,
    ) + "px";
}

// 슬래시 메뉴를 열 수 있는 입력 위치인지 확인한다.
function maybeOpenMemoSlash(index) {
  const paragraph = memoParagraphs()[index];
  if (paragraph?.textContent !== "/") {
    hideMemoMenu();
    return;
  }
  showMemoMenu(
    "블록 추가",
    paragraph.getBoundingClientRect(),
    memoBlockOptions.map(([kind, label]) => [
      label,
      () => {
        const paragraphs = memoTextParagraphs(memo.value);
        if (memo.readOnly || paragraphs[index] !== "/") return;
        rememberMemoChange("structure", { index, offset: 0 });
        paragraphs[index] =
          kind === "bullet" ? "•\u00a0" : kind === "numbered" ? "1.\u00a0" : "";
        memoFormatting = memoFormatting.filter((item) => item.index !== index);
        if (["heading", "subheading", "quote", "code"].includes(kind)) {
          memoFormatting = [
            ...memoFormatting,
            { index, text: "", kind, ranges: [] },
          ];
        }
        persistMemoContent(paragraphs.join("\n\n"), imageLayout);
        renderMemoLayout();
        refreshCreatePageButton();
        focusMemoParagraph(index, paragraphs[index].length);
      },
    ]),
  );
}

function applyMemoSelectionStyle(selection, style) {
  if (memo.readOnly || movingCapture) return;
  const paragraphs = memoTextParagraphs(memo.value);
  const { start, end } = selection;
  rememberMemoChange("format", start);
  const updated = new Map(memoFormatting.map((item) => [item.index, item]));
  for (let index = start.index; index <= end.index; index++) {
    const text = paragraphs[index];
    if (!text) continue;
    const from = index === start.index ? start.offset : 0;
    const to = index === end.index ? end.offset : text.length;
    if (from >= to || to > text.length) continue;
    const previous = updated.get(index);
    updated.set(index, {
      index,
      text,
      kind: previous?.kind,
      ranges: [...(previous?.ranges ?? []), { start: from, end: to, ...style }],
    });
  }
  memoFormatting = [...updated.values()];
  persistMemoContent(memo.value, imageLayout);
  renderMemoLayout();
  focusMemoParagraph(end.index, end.offset);
}

function openMemoSelectionMenu() {
  const selection = memoSelection();
  if (!selection || selection.collapsed || memo.readOnly || movingCapture)
    return;
  const rect = window.getSelection().getRangeAt(0).getBoundingClientRect();
  const colorNames = ["기본색", "빨강", "파랑", "초록", "보라"];
  showMemoMenu("선택한 글 서식", rect, [
    ["굵게", () => applyMemoSelectionStyle(selection, { bold: true })],
    ["굵게 해제", () => applyMemoSelectionStyle(selection, { bold: false })],
    ...memoSizes.map((size) => [
      size + "px",
      () => applyMemoSelectionStyle(selection, { size }),
    ]),
    ...memoColors.map((color, i) => [
      colorNames[i],
      () => applyMemoSelectionStyle(selection, { color }),
    ]),
  ]);
}

memoImages.addEventListener("pointerup", () =>
  requestAnimationFrame(openMemoSelectionMenu),
);
// 더블클릭하면 공백을 제외한 단어 하나를 선택한다.
memoImages.addEventListener("dblclick", (event) => {
  if (memo.readOnly || movingCapture) return;
  const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
  const point = caret && memoPoint(caret.startContainer, caret.startOffset);
  if (!point) return;
  const paragraph = memoParagraphs()[point.index];
  const segments = new Intl.Segmenter(undefined, {
    granularity: "word",
  }).segment(paragraph.textContent);
  const word = segments.containing(point.offset);
  if (word?.isWordLike) {
    const start = memoDomPoint(paragraph, word.index);
    const end = memoDomPoint(paragraph, word.index + word.segment.length);
    window
      .getSelection()
      .setBaseAndExtent(start.node, start.offset, end.node, end.offset);
  }
  requestAnimationFrame(openMemoSelectionMenu);
});

document.addEventListener("pointerdown", (event) => {
  if (!memoMenu.contains(event.target)) hideMemoMenu();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") hideMemoMenu();
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    !event.isComposing &&
    event.key.toLowerCase() === "z" &&
    !event.target.closest?.("input, textarea") &&
    !memo.readOnly
  ) {
    event.preventDefault();
    undoMemoEdit();
  }
});

function memoParagraphs() {
  return [...memoImages.querySelectorAll(".memo-paragraph")];
}

function readMemoParagraphs() {
  return memoParagraphs().map((p) =>
    p.childNodes.length === 1 && p.firstChild.nodeName === "BR"
      ? ""
      : p.innerText,
  );
}

// DOM의 선택 위치를 문단 번호와 글자 위치로 바꾼다.
function memoPoint(node, offset) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  const paragraph = element?.closest(".memo-paragraph");
  if (!memoImages.contains(paragraph)) return null;
  const prefix = document.createRange();
  prefix.selectNodeContents(paragraph);
  prefix.setEnd(node, offset);
  return {
    index: Number(paragraph.dataset.index),
    offset: prefix.toString().length,
  };
}

// 브라우저에서 선택한 범위를 메모의 시작 문단과 끝 문단, 글자 위치로 변환한다.
function memoSelection() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const start = memoPoint(range.startContainer, range.startOffset);
  const end = memoPoint(range.endContainer, range.endOffset);
  return start && end ? { start, end, collapsed: range.collapsed } : null;
}

// 서식 span이 여러 개여도 문단 기준 글자 위치를 DOM 위치로 변환한다.
function memoDomPoint(paragraph, offset) {
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && offset > node.length && walker.nextNode()) {
    offset -= node.length;
    node = walker.currentNode;
  }
  return node
    ? { node, offset: Math.min(offset, node.length) }
    : { node: paragraph, offset: 0 };
}

function focusMemoParagraph(index, offset = 0, reveal = true) {
  const paragraph = memoParagraphs()[index];
  if (!paragraph) return;
  const scrollTop = memoImages.scrollTop;
  memoImages.focus({ preventScroll: true });
  const point = memoDomPoint(paragraph, offset);
  window.getSelection().collapse(point.node, point.offset);
  if (reveal) paragraph.scrollIntoView({ block: "nearest" });
  else memoImages.scrollTop = scrollTop;
}

// 문단 사이의 캡처 배치를 보존하면서 선택된 글자를 꺼낸다.
function takeMemoText(paragraphs, { start, end }) {
  const selected = paragraphs.slice(start.index, end.index + 1);
  if (start.index === end.index) {
    const text = selected[0];
    paragraphs[start.index] =
      text.slice(0, start.offset) + text.slice(end.offset);
    return [text.slice(start.offset, end.offset)];
  }

  selected[0] = selected[0].slice(start.offset);
  selected[selected.length - 1] = selected.at(-1).slice(0, end.offset);
  paragraphs[start.index] = paragraphs[start.index].slice(0, start.offset);
  paragraphs.fill("", start.index + 1, end.index);
  paragraphs[end.index] = paragraphs[end.index].slice(end.offset);
  return selected;
}

function insertMemoText(paragraphs, { index, offset }, lines) {
  const text = paragraphs[index];
  const caret = lines.at(-1).length + (lines.length === 1 ? offset : 0);
  lines[0] = text.slice(0, offset) + lines[0];
  lines[lines.length - 1] += text.slice(offset);
  paragraphs.splice(index, 1, ...lines);
  applyParagraphChange(paragraphs, index + 1, lines.length - 1);
  focusMemoParagraph(index + lines.length - 1, caret);
}

// 선택한 범위 앞뒤의 글을 남겨 두고 새 문단들을 삽입한다.
function replaceMemoSelection(selection, lines) {
  const paragraphs = readMemoParagraphs();
  takeMemoText(paragraphs, selection);
  // 전체 본문을 지우더라도 빈 입력 줄 하나와 첨부 캡처는 유지한다.
  if (
    lines.length === 1 &&
    !lines[0] &&
    paragraphs.every((paragraph) => !paragraph)
  ) {
    const layout = pinnedMemoImageLayout(
      memoTextParagraphs(memo.value).length,
    ).map((item) => ({
      ...item,
      afterParagraph: Math.min(item.afterParagraph, 1),
    }));
    commitMemoChange([""], layout, "structure", selection.start);
    focusMemoParagraph(0);
    return;
  }
  insertMemoText(paragraphs, selection.start, lines);
}

function saveEditorInput(event) {
  if (event.isComposing || memo.readOnly || movingCapture) return;
  const paragraphs = readMemoParagraphs();
  const selection = memoSelection();
  const kind = event.inputType?.startsWith("delete")
    ? "delete"
    : event.type === "compositionend"
      ? "structure"
      : "type";
  const caret = editorInputCaret;
  editorInputCaret = undefined;
  const trailing = memoParagraphs().at(-1)?.hasAttribute("data-trailing");
  if (paragraphs.at(-1) && selection) {
    applyParagraphChange(paragraphs, 0, 0, kind, caret);
    focusMemoParagraph(selection.end.index, selection.end.offset);
    maybeOpenMemoSlash(selection.end.index);
    return;
  }
  if (trailing) paragraphs.pop();
  const refreshFormatting = Boolean(
    selection &&
    memoFormatting.some((item) => item.index === selection.end.index),
  );
  commitMemoChange(paragraphs, imageLayout, kind, caret, refreshFormatting);
  if (refreshFormatting)
    focusMemoParagraph(selection.end.index, selection.end.offset);
  if (selection) maybeOpenMemoSlash(selection.end.index);
}

memoImages.addEventListener("input", saveEditorInput);
memoImages.addEventListener("compositionend", saveEditorInput);

// 목록 기호는 일반 텍스트로 저장해 기존 메모와 백업 형식을 유지한다.
function continueMemoList(event, selection) {
  const { start, collapsed } = selection;
  if (!collapsed) return false;
  const paragraphs = readMemoParagraphs();
  const text = paragraphs[start.index];
  const prefix = text.match(/^(•|\d{1,9}\.)[ \u00a0]/)?.[0];
  const type = event.inputType;
  if (
    type === "insertText" &&
    event.data === " " &&
    start.offset === text.length &&
    (text === "*" || /^\d{1,9}\.$/.test(text))
  ) {
    event.preventDefault();
    paragraphs[start.index] = (text === "*" ? "•" : text) + "\u00a0";
    applyParagraphChange(paragraphs, 0, 0, "structure", start);
    focusMemoParagraph(start.index, paragraphs[start.index].length);
    return true;
  }
  if (
    (type !== "insertParagraph" && type !== "insertLineBreak") ||
    !prefix ||
    start.offset < prefix.length
  )
    return false;
  event.preventDefault();
  if (!text.slice(prefix.length).trim()) {
    paragraphs[start.index] = "";
    applyParagraphChange(paragraphs, 0, 0, "structure", start);
    focusMemoParagraph(start.index);
  } else {
    const marker = prefix.startsWith("•")
      ? "•"
      : Number.parseInt(prefix, 10) + 1 + ".";
    replaceMemoSelection(selection, ["", marker + "\u00a0"]);
  }
  return true;
}

// 브라우저가 본문을 바꾸기 전에 실행 취소와 문단 편집을 처리한다.
memoImages.addEventListener("beforeinput", (event) => {
  if (memo.readOnly || movingCapture) {
    event.preventDefault();
    return;
  }
  if (event.inputType === "historyUndo") {
    event.preventDefault();
    undoMemoEdit();
    return;
  }
  if (event.inputType === "historyRedo") {
    event.preventDefault();
    return;
  }
  const selection = memoSelection();
  if (!selection || event.isComposing) return;

  if (continueMemoList(event, selection)) return;
  editorInputCaret = selection.start;
  const { start, end, collapsed } = selection;
  const type = event.inputType;

  if (type === "insertParagraph" || type === "insertLineBreak") {
    event.preventDefault();

    const paragraph = memoParagraphs()[start.index];

    //맨 아래 빈 입력칸에서 Enter를 눌러도 빈블록이 안쌓이게함
    if (
      collapsed &&
      paragraph?.hasAttribute("data-placeholder") &&
      !readMemoParagraphs()[start.index]
    ) {
      return;
    }

    const paragraphs = memoStoredParagraphs();

    //문단 끝에서 엔터를 누르면 바로 아래 캡처 뒤에 새입력칸을 만듬
    if (collapsed && start.offset === paragraphs[start.index]?.length) {
      const nextIndex = start.index + 1;
      paragraphs.splice(nextIndex, 0, "");
      applyParagraphChange(paragraphs, nextIndex + 1, 1, "structure", start);
      focusMemoParagraph(nextIndex);
      return;
    }
    //문단 중간에서 엔터를 누르면 커서 위치에서 두 블록으로 나눈다.
    replaceMemoSelection(selection, ["", ""]);
  } else if (
    start.index !== end.index &&
    (type.startsWith("delete") || type === "insertText")
  ) {
    event.preventDefault();
    replaceMemoSelection(selection, [event.data ?? ""]);
  } else if (collapsed && type.startsWith("delete")) {
    const text = readMemoParagraphs()[start.index];
    const backwards = type === "deleteContentBackward";
    const forwards = type === "deleteContentForward";
    if (
      type.endsWith("Backward")
        ? start.offset !== 0
        : start.offset !== text.length
    )
      return;
    event.preventDefault();
    if (backwards && start.index > 0)
      mergeMemoParagraphs(start.index, start.index - 1, true);
    if (forwards) mergeMemoParagraphs(start.index + 1, start.index, true);
  }
});

memoImages.addEventListener("keydown", (event) => {
  if (
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    event.key === "Enter" &&
    !event.isComposing &&
    !memo.readOnly &&
    !movingCapture
  ) {
    event.preventDefault();
    splitSelectedMemoText(memoSelection());
    return;
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === "a" &&
    !memo.readOnly
  ) {
    const paragraphs = memoParagraphs();
    if (!paragraphs.length) return;
    event.preventDefault();
    const range = document.createRange();
    range.setStart(paragraphs[0], 0);
    const last = paragraphs.at(-1);
    range.setEnd(last, last.childNodes.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return;
  }
  const backspace =
    event.key === "Backspace" &&
    !event.isComposing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey;
  if (
    (!backspace && !isDeleteKey(event)) ||
    movingCapture ||
    memo.readOnly ||
    event.target.closest("img")
  )
    return;
  const selection = memoSelection();
  if (!selection?.collapsed) return;
  const { index, offset } = selection.start;
  const paragraphs = readMemoParagraphs();
  const text = paragraphs[index];

  if (backspace) {
    // 목록 표시나 앞쪽 들여쓰기를 먼저 벗겨 본문은 유지한다.
    const marker = text.match(/^(?:•|\d{1,9}\.)[ \u00a0]/)?.[0];
    const indent = text.match(/^[ \t\u00a0]+/)?.[0];
    if (marker && offset <= marker.length) {
      event.preventDefault();
      const stored = memoStoredParagraphs();
      stored[index] = text.slice(marker.length);
      applyParagraphChange(stored, 0, 0, "structure", selection.start);
      focusMemoParagraph(index);
      return;
    }
    if (indent && offset <= indent.length) {
      event.preventDefault();
      const end = offset || indent.length;
      const start = indent[end - 1] === "\t" ? end - 1 : Math.max(0, end - 4);
      const stored = memoStoredParagraphs();
      stored[index] = text.slice(0, start) + text.slice(end);
      applyParagraphChange(stored, 0, 0, "structure", selection.start);
      focusMemoParagraph(index, start);
      return;
    }
    if (
      offset === 0 &&
      memoFormatting.some(
        (item) => item.index === index && item.kind === "quote",
      )
    ) {
      event.preventDefault();
      rememberMemoChange("structure", { index, offset });
      memoFormatting = memoFormatting.map((item) =>
        item.index === index ? { ...item, kind: undefined } : item,
      );
      persistMemoContent(memo.value, imageLayout);
      renderMemoLayout();
      focusMemoParagraph(index);
      return;
    }
  }

  if (text) return;
  event.preventDefault();
  if (paragraphs.length === 1) return;
  if (memoParagraphs()[index].hasAttribute("data-trailing")) {
    if (backspace && index > 0)
      focusMemoParagraph(index - 1, paragraphs[index - 1].length);
    return;
  }
  paragraphs.splice(index, 1);
  if (memoParagraphs().at(-1)?.hasAttribute("data-trailing")) paragraphs.pop();
  applyParagraphChange(paragraphs, index + 1, -1, "structure", selection.start);
  const target =
    backspace && index > 0 ? index - 1 : Math.min(index, paragraphs.length - 1);
  focusMemoParagraph(
    target,
    backspace && index > 0 ? paragraphs[target].length : 0,
    false,
  );
});
//잘라내기 붙여넣기
memoImages.addEventListener("cut", (event) => {
  const selection = memoSelection();
  if (
    !selection ||
    selection.collapsed ||
    memo.readOnly ||
    movingCapture ||
    !event.clipboardData
  )
    return;
  const text = takeMemoText(readMemoParagraphs(), selection).join("\n\n");
  if (!text) return;
  event.preventDefault();
  event.clipboardData.setData("text/plain", text);

  //ctrl+x로 잘라내 빈문단을 메움
  const paragraphs = memoStoredParagraphs();
  const before = [...paragraphs];
  const { start, end } = selection;

  //화면에 표시된 마지막 빈칸 까지 포함해서 선택 범위를 처리한다.
  const visibleParagraphs = readMemoParagraphs();
  takeMemoText(visibleParagraphs, selection);

  //저장할 문단에는 화면에만 표시되는 마지막 빈칸을 빼고 반영
  paragraphs.splice(
    0,
    paragraphs.length,
    ...visibleParagraphs.slice(0, before.length),
  );

  // 잘라낸 글자만 지우고, 이번에 비워진 문단만 접는다.
  const remaining = [];
  const boundaryMap = [0];

  paragraphs.forEach((paragraph, index) => {
    const emptieByCut =
      index >= start.index &&
      index <= end.index &&
      (before[index] !== "" || (index > start.index && index < end.index)) &&
      paragraph === "";

    if (!emptieByCut) remaining.push(paragraph);
    boundaryMap.push(remaining.length);
  });

  //사라진 문단 수만큼 캡처위치도 당김
  const layout = pinnedMemoImageLayout(before.length).map((item) => ({
    ...item,
    afterParagraph: boundaryMap[item.afterParagraph],
  }));

  const targetIndex = boundaryMap[start.index];
  commitMemoChange(
    remaining.length ? remaining : [""],
    layout,
    "structure",
    start,
  );
  focusMemoParagraph(targetIndex, start.offset, false);
});

// 클립보드 내용을 확인해 이미지와 일반 텍스트를 각각 알맞은 방식으로 붙인다.
memoImages.addEventListener("paste", (event) => {
  event.preventDefault(); // 브라우저의 기본 붙여넣기를 막는다.

  if (memo.readOnly || movingCapture) return;

  let selection = memoSelection();

  // 커서 위치를 읽지 못하면 마지막 입력칸을 사용한다.
  if (!selection) {
    if (document.activeElement !== memoImages) return;

    const paragraphs = readMemoParagraphs();
    const index = paragraphs.length - 1;
    if (index < 0) return;

    const point = { index, offset: paragraphs[index].length };
    selection = { start: point, end: point, collapsed: true };
  }
  if (memo.readOnly || movingCapture) return;

  // 이미지 데이터가 클립보드의 파일 또는 항목으로 들어올 수 있다.
  const clipboard = event.clipboardData;
  const image =
    Array.from(clipboard?.files ?? []).find((file) =>
      file.type.startsWith("image/"),
    ) ??
    Array.from(clipboard?.items ?? [])
      .find((item) => item.kind === "file" && item.type.startsWith("image/"))
      ?.getAsFile();
  if (image) {
    void handleImagePaste(image, selection.start);
    return;
  }

  //문단 끝에서 붙여넣기 해서 텍스트를 붙이면 바로 아래에서 새 텍스트 블록으로 들어가게함
  const text = clipboardData?.getData("text/plain");
  if (!text) return;

  const lines = text.split(/\r?\n/);
  const { index, offset } = selection.start;
  const paragraphs = memoStoredParagraphs();
  const current = paragraphs[index];

  // 글이 있는 문단 끝에서는  붙여넣은 내용을 새 블록으로 추가한다.
  if (selection.collapsed && current && offset === current.length) {
    const nextIndex = index + 1;
    paragraphs.splice(nextIndex, 0, ...lines);

    // 현재 문단 아래에 이미 붙어 있는 캡처의 위치는 유지된다.
    applyParagraphChange(
      paragraphs,
      nextIndex + 1,
      lines.length,
      "structure",
      selection.start,
    );
    focusMemoParagraph(nextIndex + lines.length - 1, lines.at(-1).length);
    return;
  }
  replaceMemoSelection(selection, lines); //selection 위젯커서위치와 드레그 범위

  if (text) replaceMemoSelection(selection, text.split(/\r?\n/));
});

const memoBlockDragType = "application/x-memo-paragraph";
let draggedMemoText = null;
let memoDropGroup = null;

function clearMemoDrop() {
  if (memoDropGroup) delete memoDropGroup.dataset.memoDrop;
  memoDropGroup = null;
}

// 마지막 빈 입력 줄은 드롭 위치로만 쓰고 저장된 문단 순서에는 넣지 않는다.
function memoStoredParagraphs() {
  const paragraphs = readMemoParagraphs();
  if (memoParagraphs().at(-1)?.hasAttribute("data-trailing")) paragraphs.pop();
  return paragraphs;
}

function pinnedMemoImageLayout(count) {
  const positions = new Map(
    imageLayout.map(({ imageId, afterParagraph }) => [imageId, afterParagraph]),
  );
  return Array.from(capturePreviews.keys(), (imageId) => ({
    imageId,
    afterParagraph: Math.min(positions.get(imageId) ?? count, count),
  }));
}

// 문단을 옮길 때 그 문단 아래에 붙여 둔 캡처도 함께 옮긴다.
function commitMemoBlockOrder(rows, layout, index, caret = 0) {
  const nextPositions = new Map();
  rows.forEach(({ oldIndex, mergedIndex }, index) => {
    if (oldIndex !== undefined) nextPositions.set(oldIndex + 1, index + 1);
    if (mergedIndex !== undefined)
      nextPositions.set(mergedIndex + 1, index + 1);
  });
  const nextLayout = layout.map((item) => ({
    ...item,
    afterParagraph: nextPositions.get(item.afterParagraph) ?? 0,
  }));
  commitMemoChange(
    rows.map(({ text }) => text),
    nextLayout,
    "structure",
  );
  focusMemoParagraph(index, caret);
}

function moveMemoParagraph(index, boundary) {
  const rows = memoStoredParagraphs().map((text, oldIndex) => ({
    text,
    oldIndex,
  }));
  if (!rows[index] || boundary === index || boundary === index + 1) return;

  const layout = pinnedMemoImageLayout(rows.length);
  const [row] = rows.splice(index, 1);
  const target = boundary > index ? boundary - 1 : boundary;
  rows.splice(target, 0, row);
  commitMemoBlockOrder(rows, layout, target);
}

function joinMemoText(first, second, separator) {
  if (!first || !second) return first + second;
  // 저장 형식에서 두 줄바꿈은 문단 경계이므로 합친 문단에는 한 줄만 둔다.
  return separator
    ? first.replace(/\n+$/, "") + separator + second.replace(/^\n+/, "")
    : first + second;
}

// 가운데에 놓은 문단은 대상에 합치고, 두 문단의 캡처도 그 아래에 둔다.
function mergeMemoParagraphs(sourceIndex, targetIndex, joiningAtCaret = false) {
  const rows = memoStoredParagraphs().map((text, oldIndex) => ({
    text,
    oldIndex,
  }));
  if (sourceIndex === targetIndex || !rows[sourceIndex] || !rows[targetIndex])
    return;
  const layout = pinnedMemoImageLayout(rows.length);
  const target = rows[targetIndex];
  const [source] = rows.splice(sourceIndex, 1);
  const offset = target.text.length;
  target.text = joinMemoText(
    target.text,
    source.text,
    joiningAtCaret ? "" : "\n",
  );
  target.mergedIndex = sourceIndex;
  commitMemoBlockOrder(rows, layout, rows.indexOf(target), offset);
}

function splitSelectedMemoText(selection) {
  if (!selection || selection.collapsed) return;
  const { start, end } = selection;
  const paragraphs = memoStoredParagraphs();
  const rows = [];
  let selectedIndex = start.index;
  for (const [oldIndex, text] of paragraphs.entries()) {
    const cuts = [start, end]
      .filter(
        (point) =>
          point.index === oldIndex &&
          point.offset > 0 &&
          point.offset < text.length,
      )
      .map(({ offset }) => offset);
    let from = 0;
    for (const offset of cuts) {
      rows.push({ text: text.slice(from, offset) });
      from = offset;
    }
    if (oldIndex === start.index && start.offset > 0) selectedIndex++;
    rows.push({ text: text.slice(from), oldIndex });
  }
  if (rows.length !== paragraphs.length) {
    commitMemoBlockOrder(
      rows,
      pinnedMemoImageLayout(paragraphs.length),
      selectedIndex,
    );
  }
}

// 선택한 글을 놓은 위치에 따라 기존 문단에 합치거나 별도 문단으로 옮긴다.
function moveSelectedMemoText(selection, target) {
  const { boundary, mergeIndex } = target;
  const { start, end } = selection;
  if (
    (boundary > start.index && boundary <= end.index) ||
    (mergeIndex !== undefined &&
      mergeIndex >= start.index &&
      mergeIndex <= end.index)
  )
    return;

  const original = memoStoredParagraphs();
  const paragraphs = readMemoParagraphs();
  const selected = takeMemoText(paragraphs, selection);
  const first = selected.findIndex((text) => text.length > 0);
  if (first === -1) return;
  const last = selected.findLastIndex((text) => text.length > 0);

  const layout = pinnedMemoImageLayout(original.length);
  const anchored = new Set(layout.map(({ afterParagraph }) => afterParagraph));
  const rows = original
    .map((text, oldIndex) => ({ text: paragraphs[oldIndex], oldIndex }))
    .filter(
      ({ text, oldIndex }) =>
        text || !original[oldIndex] || anchored.has(oldIndex + 1),
    );
  const moved = selected.slice(first, last + 1);
  if (mergeIndex !== undefined) {
    const row = rows.find((item) => item.oldIndex === mergeIndex);
    if (!row) return;
    row.text = joinMemoText(row.text, moved.filter(Boolean).join("\n"), "\n");
    commitMemoBlockOrder(rows, layout, rows.indexOf(row));
    return;
  }
  const index = rows.filter(({ oldIndex }) => oldIndex < boundary).length;
  rows.splice(index, 0, ...moved.map((text) => ({ text })));
  commitMemoBlockOrder(rows, layout, index);
}

function memoDropPosition(element, clientY) {
  const group =
    element?.closest("[data-after-paragraph]") ?? memoImages.lastElementChild;
  const paragraph = group?.querySelector(".memo-paragraph");
  if (!group) return null;
  if (!paragraph) return { group, side: "after", boundary: 0 };

  const bounds = paragraph.getBoundingClientRect();
  const relative = (clientY - bounds.top) / Math.max(bounds.height, 1);
  const index = Number(paragraph.dataset.index);
  const count = memoStoredParagraphs().length;
  if (relative >= 0.24 && relative <= 0.76 && index < count) {
    return { group, side: "merge", mergeIndex: index, boundary: index };
  }
  const after = relative >= 0.5;
  return {
    group,
    side: after ? "after" : "before",
    boundary: Math.min(index + Number(after), count),
  };
}

function showMemoDrop(target) {
  clearMemoDrop();
  if (!target) return;
  memoDropGroup = target.group;
  memoDropGroup.dataset.memoDrop = target.side;
}

// 글자 위에서는 브라우저가 텍스트를 선택한다. 문단의 오른쪽 끝이나 Alt+드래그로 옮긴다.
let pointerMemoDrag = null;
let memoDragPoint = null;
let memoDragFrame = 0;

// 포인터가 가장자리에 머물러도 연속 스크롤하고 드롭 위치를 다시 계산한다.
function followMemoDrag(event) {
  memoDragPoint = {
    clientX: event.clientX,
    clientY: event.clientY,
    isCapture: event.dataTransfer?.types.includes("application/x-memo-capture"),
  };
  if (!memoDragFrame) memoDragFrame = requestAnimationFrame(scrollMemoDrag);
}

// 드래그 중 포인터가 위아래 가장자리에 닿으면 메모를 자동으로 스크롤한다.
function scrollMemoDrag() {
  memoDragFrame = 0;
  if (!memoDragPoint) return;
  const bounds = memoImages.getBoundingClientRect();
  const y = memoDragPoint.clientY;
  const margin = 32;
  const distance =
    y > bounds.bottom - margin
      ? y - (bounds.bottom - margin)
      : Math.min(0, y - (bounds.top + margin));
  const before = memoImages.scrollTop;
  if (distance)
    memoImages.scrollTop +=
      Math.sign(distance) * Math.min(18, Math.ceil(Math.abs(distance) / 2));
  showMemoDrop(memoPointerTarget(memoDragPoint));
  if (memoImages.scrollTop !== before)
    memoDragFrame = requestAnimationFrame(scrollMemoDrag);
}

function stopMemoDragScroll() {
  if (memoDragFrame) cancelAnimationFrame(memoDragFrame);
  memoDragFrame = 0;
  memoDragPoint = null;
}

window.addEventListener("blur", stopMemoDragScroll);

memoImages.addEventListener("pointerdown", (event) => {
  if (
    event.button !== 0 ||
    event.pointerType !== "mouse" ||
    event.shiftKey ||
    memo.readOnly ||
    movingCapture
  )
    return;
  const paragraph = event.target.closest?.(".memo-paragraph");
  if (!paragraph?.textContent || paragraph.hasAttribute("data-trailing"))
    return;
  const selection = memoSelection();
  if (selection && !selection.collapsed) return;

  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const hitsText = Array.from(range.getClientRects()).some(
    (rect) =>
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom,
  );
  const insideMoveEdge =
    event.clientX >= paragraph.getBoundingClientRect().right - 10;
  if (!event.altKey && (hitsText || !insideMoveEdge)) return;

  event.preventDefault();
  const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
  const point = caret && memoPoint(caret.startContainer, caret.startOffset);
  pointerMemoDrag = {
    id: event.pointerId,
    paragraph,
    index: Number(paragraph.dataset.index),
    offset: point?.offset ?? paragraph.textContent.length,
    x: event.clientX,
    y: event.clientY,
    moved: false,
  };
  memoImages.setPointerCapture(event.pointerId);
});

function memoPointerTarget(event) {
  const node = document.elementFromPoint(event.clientX, event.clientY);
  if (!memoImages.contains(node)) return null;

  const target = memoDropPosition(node, event.clientY);

  //이미지를 문단 위에 끌어오면 그문단 아래에 삽입선을 표시한다.
  if (event.isCapture && target?.side === "merge") {
    return { ...target, side: "after", boundary: target.mergeIndex + 1 };
  }

  return target;
}

memoImages.addEventListener("pointermove", (event) => {
  const drag = pointerMemoDrag;
  if (!drag || drag.id !== event.pointerId) return;
  if (
    !drag.moved &&
    Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5
  )
    return;
  drag.moved = true;
  memoImages.dataset.draggingParagraph = "";
  followMemoDrag(event);
});

function finishMemoPointerDrag(event) {
  const drag = pointerMemoDrag;
  if (!drag || drag.id !== event.pointerId) return;
  pointerMemoDrag = null;
  delete memoImages.dataset.draggingParagraph;
  stopMemoDragScroll();
  clearMemoDrop();
  if (event.type !== "pointerup" || memo.readOnly || movingCapture) return;
  if (!drag.moved) {
    focusMemoParagraph(drag.index, drag.offset);
    return;
  }
  const target = memoPointerTarget(event);
  if (!target) return;
  if (target.side === "merge")
    mergeMemoParagraphs(drag.index, target.mergeIndex);
  else moveMemoParagraph(drag.index, target.boundary);
}

memoImages.addEventListener("pointerup", finishMemoPointerDrag);
memoImages.addEventListener("pointercancel", finishMemoPointerDrag);
memoImages.addEventListener("lostpointercapture", finishMemoPointerDrag);

memoImages.addEventListener("dragstart", (event) => {
  if (
    memo.readOnly ||
    movingCapture ||
    event.target.closest?.("img") ||
    event.dataTransfer.types.includes("application/x-memo-capture")
  )
    return;

  const selection = memoSelection();
  if (!selection || selection.collapsed) return;
  draggedMemoText = { selection, memoId: activeMemoId, text: memo.value };
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(memoBlockDragType, "move");
});

memoImages.addEventListener("dragend", () => {
  draggedMemoText = null;
  stopMemoDragScroll();
  clearMemoDrop();
});

memoImages.addEventListener("dragleave", (event) => {
  if (!memoImages.contains(event.relatedTarget)) {
    stopMemoDragScroll();
    clearMemoDrop();
  }
});

memoImages.addEventListener("dragover", (event) => {
  if (event.dataTransfer.types.includes("Files")) {
    event.preventDefault();
    event.dataTransfer.dropEffect =
      memo.readOnly || movingCapture ? "none" : "copy";
    return;
  }
  const isCapture = event.dataTransfer.types.includes(
    "application/x-memo-capture",
  );
  if (
    !isCapture &&
    (!draggedMemoText || !event.dataTransfer.types.includes(memoBlockDragType))
  )
    return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  followMemoDrag(event);
});

// 파일은 놓은 글자 위치에 붙이고, 문단 밖이라면 가장 가까운 문단 경계를 사용한다.
function dropMemoImageFiles(event) {
  if (memo.readOnly || movingCapture) return;
  const images = Array.from(event.dataTransfer.files).filter(
    (file) =>
      file.type.startsWith("image/") ||
      (!file.type && /\.(png|jpe?g|gif|bmp|webp|avif)$/i.test(file.name)),
  );
  if (!images.length) return;
  const target = memoDropPosition(event.target, event.clientY);
  const paragraphs = memoStoredParagraphs();
  const boundary = target?.boundary ?? paragraphs.length;
  const range = document.caretRangeFromPoint(event.clientX, event.clientY);
  const point =
    event.target.closest?.(".memo-paragraph") && range
      ? memoPoint(range.startContainer, range.startOffset)
      : null;
  const index = Math.max(0, boundary - 1);
  const position = point ?? {
    index,
    offset: boundary ? (paragraphs[index]?.length ?? 0) : 0,
  };
  void (async () => {
    for (const file of images) await handleImagePaste(file, position);
  })();
}

// 파일은 이미지로 추가하고 문단이나 선택한 글은 놓은 위치로 옮긴다.
memoImages.addEventListener("drop", (event) => {
  event.preventDefault();
  if (event.dataTransfer.files.length) {
    clearMemoDrop();
    dropMemoImageFiles(event);
    return;
  }
  stopMemoDragScroll();
  const imageId = event.dataTransfer.getData("application/x-memo-capture");
  if (imageId && capturePreviews.has(imageId)) {
    const target = memoDropPosition(event.target, event.clientY);
    clearMemoDrop();
    if (target)
      void moveCapture(
        imageId,
        target.side === "merge" ? target.mergeIndex + 1 : target.boundary,
      );
    return;
  }
  if (!event.dataTransfer.types.includes(memoBlockDragType)) return;
  const drag = draggedMemoText;
  draggedMemoText = null;
  const target = memoDropPosition(event.target, event.clientY);
  clearMemoDrop();
  if (
    !drag ||
    !target ||
    drag.memoId !== activeMemoId ||
    drag.text !== memo.value ||
    memo.readOnly ||
    movingCapture
  )
    return;
  moveSelectedMemoText(drag.selection, target);
});

function applyParagraphChange(
  paragraphs,
  number,
  offset,
  kind = "structure",
  caret,
) {
  const oldParagraphCount = memo.value.split(/\n[ \t]*\n/).length;
  const layout = pinnedMemoImageLayout(oldParagraphCount).map((item) =>
    offset !== 0 && item.afterParagraph >= number
      ? { ...item, afterParagraph: item.afterParagraph + offset }
      : item,
  );
  commitMemoChange(paragraphs, layout, kind, caret);
}

// 캡처를 놓은 문단의 위치로 배치 정보를 갱신한다.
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
      rememberMemoChange("image-move");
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
  return (
    !event.isComposing &&
    !event.repeat &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key === "Backspace" || event.key === "Delete")
  );
}

// 잘라내기를 선택하면 캡처를 클립보드에 복사하면서 메모에서 제거한다.
async function deleteCapture(imageId, cut = false) {
  if (memo.readOnly || movingCapture) return;

  const memoId = activeMemoId;
  const nextLayout = imageLayout.filter((item) => item.imageId !== imageId);
  movingCapture = true;
  try {
    const saved = saveQueue.then(async () => {
      await window.memoApi.deleteImage(memoId, imageId, cut);
      if (activeMemoId === memoId) {
        const source = captureSources.get(capturePreviews.get(imageId));
        if (source) {
          rememberMemoChange("image-delete", undefined, {
            deletedImage: { id: imageId, source },
          });
        }
        capturePreviews.delete(imageId);
        imageLayout = nextLayout;
        renderMemoLayout();
        refreshCreatePageButton();
        memoImages.focus({ preventScroll: true });
      }
      await window.memoApi.saveImageLayout(memoId, nextLayout);
    });
    saveQueue = saved.catch(() => {});
    await saved;
  } catch {
    document.getElementById("memo-status").textContent = capturePreviews.has(
      imageId,
    )
      ? "캡처를 삭제하지 못했어요."
      : "캡처 배치를 저장하지 못했어요.";
  } finally {
    movingCapture = false;
  }
}

function showImage(image, imageId, render = true) {
  //이미지 붙여넣기했을때 상태를불러옴
  const previewUrl = URL.createObjectURL(image);
  const preview = document.createElement("img");
  preview.dataset.imageId = imageId;
  preview.tabIndex = 0;
  preview.title = "선택 후 Delete 또는 Backspace로 삭제";
  preview.addEventListener("click", () => preview.focus());
  preview.addEventListener("keydown", (event) => {
    const cut =
      (event.ctrlKey || event.metaKey) &&
      !event.shiftKey &&
      !event.altKey &&
      !event.isComposing &&
      !event.repeat &&
      event.key.toLowerCase() === "x";
    if ((!cut && !isDeleteKey(event)) || memo.readOnly) return;
    event.preventDefault();
    void deleteCapture(imageId, cut);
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
  captureSources.set(preview, image);
  capturePreviews.set(imageId, preview);
  if (render) {
    renderMemoLayout();
    refreshCreatePageButton();
  }
}

// 커서 양쪽을 두 문단으로 나누고 글자 서식도 각 문단에 보존한다.
function splitMemoFormatting(index, offset, text) {
  return memoFormatting.flatMap((item) => {
    if (item.index !== index) {
      return [
        { ...item, index: item.index > index ? item.index + 1 : item.index },
      ];
    }
    return [
      [0, offset],
      [offset, text.length],
    ].map(([start, end], part) => ({
      ...item,
      index: index + part,
      text: text.slice(start, end),
      ranges: item.ranges.flatMap((range) => {
        const from = Math.max(start, range.start);
        const to = Math.min(end, range.end);
        return from < to
          ? [{ ...range, start: from - start, end: to - start }]
          : [];
      }),
    }));
  });
}

// 문단 중간에 이미지를 붙이면 커서를 기준으로 앞뒤 글을 나눠 그 사이에 놓는다.
async function handleImagePaste(image, { index, offset }) {
  if (memo.readOnly || movingCapture) return;

  const memoId = activeMemoId;
  const originalText = memo.value;
  const paragraphs = memoStoredParagraphs();
  const text = paragraphs[index] ?? "";
  const split = offset > 0 && offset < text.length;
  const boundary = Math.min(index + (offset > 0 ? 1 : 0), paragraphs.length);
  const status = document.getElementById("memo-status");
  status.textContent = "";
  movingCapture = true;
  try {
    const saved = saveQueue.then(async () => {
      const bytes = new Uint8Array(await image.arrayBuffer());
      return window.memoApi.saveImage(bytes, memoId);
    });
    saveQueue = saved.catch(() => {});
    const imageId = await saved;
    if (memoId !== activeMemoId) return;

    const layout = pinnedMemoImageLayout(paragraphs.length);
    // 문단 경계에 붙여넣을 때도 이미지 추가를 실행 취소할 수 있어야 한다.
    rememberMemoChange(
      "image-paste",
      { index, offset },
      { addedImageId: imageId },
    );
    // 이미 붙어 있던 캡처는 원래 따라가던 문단의 뒤에 둔다.
    if (split && memo.value === originalText) {
      memoFormatting = splitMemoFormatting(index, offset, text);
      paragraphs.splice(index, 1, text.slice(0, offset), text.slice(offset));
      for (const item of layout) {
        if (item.afterParagraph >= boundary) item.afterParagraph++;
      }
    }

    showImage(image, imageId, false);
    persistMemoContent(
      split && memo.value === originalText
        ? paragraphs.join("\n\n")
        : memo.value,
      [...layout, { imageId, afterParagraph: boundary }],
    );
    renderMemoLayout();
    refreshCreatePageButton();
    //캡처 다음 입력칸에 커서를 놓고, 화면 밖이면 스크롤 한다.
    focusMemoParagraph(boundary, 0);
  } catch {
    status.textContent = "캡처를 저장하지 못했습니다.";
  } finally {
    movingCapture = false;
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
// 탭 개수와 창 너비에 맞춰 각 탭의 표시 공간을 계산한다.
// 탭마다 공간을 나눠 제목을 줄이고, 더 좁으면 메모 아이콘만 표시한다.
function fitMemoTabs() {
  const tabs = [...tabList.querySelectorAll(".memo-tab")];
  const available = tabList.clientWidth;
  if (!tabs.length || !available) return;

  const gap = parseFloat(getComputedStyle(tabList).columnGap) || 0;
  const visibleCount = Math.min(
    tabs.length,
    Math.max(1, Math.floor((available + gap) / (27 + gap))),
  );
  const width = Math.min(
    164,
    (available - gap * (visibleCount - 1)) / visibleCount,
  );
  const density = width < 60 ? "icons" : width < 112 ? "compact" : "full";
  const activeIndex = tabs.findIndex((tab) => tab.dataset.selected === "true");
  const showsActiveInOverflow = activeIndex >= visibleCount;

  tabList.style.setProperty("--memo-tab-width", width + "px");
  tabList.dataset.density = density;
  tabs.forEach((tab, index) => {
    // 목록에서 연 메모도 마지막으로 보이는 자리에 표시한다.
    tab.hidden = showsActiveInOverflow
      ? index !== activeIndex && index >= visibleCount - 1
      : index >= visibleCount;
  });

  const summary = memoListMenu.querySelector("summary");
  summary.querySelector("span").textContent =
    visibleCount < tabs.length ? "…" : "▾";
  allTabs
    .querySelector(".memo-overflow-actions")
    ?.toggleAttribute("hidden", density === "full");
}

const memoTabPreview = document.createElement("div");
memoTabPreview.className = "memo-tab-preview";
memoTabPreview.hidden = true;
memoTabPreview.setAttribute("aria-hidden", "true");
document.body.append(memoTabPreview);
let tabPreviewTimer;
let previewTarget;

function hideTabPreview() {
  clearTimeout(tabPreviewTimer);
  previewTarget = null;
  memoTabPreview.hidden = true;
}

// 잠깐 머문 탭만 읽고, 마우스가 떠난 뒤 도착한 응답은 무시한다.
function scheduleTabPreview(button, id, title) {
  hideTabPreview();
  if (memo.readOnly || memoListMenu.open) return;
  previewTarget = button;
  tabPreviewTimer = setTimeout(async () => {
    try {
      const text =
        id === activeMemoId ? memo.value : (await window.memoApi.load(id)).text;
      if (previewTarget !== button || !button.isConnected || memo.readOnly)
        return;
      const heading = document.createElement("strong");
      heading.textContent = title;
      const excerpt = document.createElement("p");
      excerpt.textContent =
        text.trim().slice(0, 240) || "아직 작성한 내용이 없어요.";
      memoTabPreview.replaceChildren(heading, excerpt);
      memoTabPreview.hidden = false;
      const rect = button.getBoundingClientRect();
      memoTabPreview.style.left =
        Math.max(
          4,
          Math.min(rect.left, innerWidth - memoTabPreview.offsetWidth - 4),
        ) + "px";
      memoTabPreview.style.top =
        Math.min(
          rect.bottom + 7,
          innerHeight - memoTabPreview.offsetHeight - 4,
        ) + "px";
    } catch {
      hideTabPreview();
    }
  }, 450);
}

window.addEventListener("resize", hideTabPreview);
memoListMenu.addEventListener("toggle", hideTabPreview);

new ResizeObserver(fitMemoTabs).observe(tabList);

// 탭 목록을 다시 그릴 때 이전 탭의 미리보기가 남지 않게 한다.
function renderTabs() {
  hideTabPreview();
  const title = activeMemoId
    ? memoTitles.get(activeMemoId) ||
      `메모 ${memoIds.indexOf(activeMemoId) + 1}`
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
    const tabTitle = button.textContent;
    button.setAttribute("aria-label", tabTitle);
    button.addEventListener("pointerenter", () =>
      scheduleTabPreview(button, id, tabTitle),
    );
    button.addEventListener("pointerleave", hideTabPreview);
    button.addEventListener("focus", () =>
      scheduleTabPreview(button, id, tabTitle),
    );
    button.addEventListener("blur", hideTabPreview);
    button.addEventListener("pointerdown", hideTabPreview);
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
        setMemoReadOnly(true);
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
          setMemoReadOnly(false);
          renderMemoLayout();
        }
        return;
      }

      setMemoReadOnly(true);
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
        setMemoReadOnly(false);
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
        setMemoReadOnly(false);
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

  // 목록에서 연 메모도 제목 변경과 삭제 버튼에 접근할 수 있다.
  if (activeMemoId) {
    const actions = document.createElement("div");
    actions.className = "memo-overflow-actions";
    actions.hidden = true;
    const activeId = activeMemoId;
    for (const [label, action] of [
      ["제목 변경", () => openRenameDialog(activeId, title)],
      ["현재 메모 삭제", () => void deleteMemoTab(activeId, title)],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        memoListMenu.open = false;
        action();
      });
      actions.append(button);
    }
    allTabs.append(actions);
  }
  fitMemoTabs();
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
  setMemoReadOnly(true);
  try {
    await saveQueue;
    await window.memoApi.deleteTab(id);
    pendingDrafts.delete(id);
    memoUndoHistory.delete(id);
    await removeLocalTab(id);
    if (fromKeyboard) focusMemoParagraph(0);
  } catch {
    status.textContent = "메모를 삭제하지 못했어요.";
  } finally {
    setMemoReadOnly(false);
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
  setMemoReadOnly(true);
  const visibleIds = memoIds.filter(
    (id) => id !== previousId && !detachedIds.has(id),
  );
  let nextId =
    visibleIds[Math.max(0, Math.min(index - 1, visibleIds.length - 1))];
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
    setMemoReadOnly(false);
    capturePreviews.clear();
    imageLayout = [];
    memoImages.replaceChildren();
    updateSaveState("");
    refreshCreatePageButton();
  }
}

// 현재 탭의 저장이 끝나야 다른 탭을 열어 미저장 내용을 보호한다.
async function openMemo(id) {
  if (memo.readOnly || movingCapture || id === activeMemoId) return;

  setMemoReadOnly(true);
  await saveQueue;
  if (pendingDrafts.has(activeMemoId)) {
    setMemoReadOnly(false);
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

const loaded = window.memoApi
  .loadTabs()
  .then(async (tabs) => {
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
  })
  .catch(() => {
    document.getElementById("memo-status").textContent =
      "메모 목록을 불러오지 못했어요.";
  });

window.memoApi.onAppend(async (text) => {
  await loaded;
  if (memo.readOnly || !activeMemoId)
    throw new Error("메모를 아직 불러오지 못했어요.");
  rememberMemoChange("structure");
  const previousText = memo.value;
  memo.value = previousText.trim()
    ? previousText.trimEnd() + "\n\n" + text
    : text;
  memoFormatting = reconcileMemoFormatting(
    memoFormatting,
    memoTextParagraphs(previousText),
    memoTextParagraphs(memo.value),
  );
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
  document.querySelector(".memo-tabs").inert = true;
  setMemoReadOnly(true);
  renderMemoLayout();
  refreshCreatePageButton();

  await saveQueue;
  if (accountSwitchLock !== requestId) return;

  window.memoApi.replyAccountSwitch(requestId, pendingDrafts.size === 0);
});

window.memoApi.onCancelAccountSwitch(() => {
  if (!accountSwitchLock) return;

  accountSwitchLock = null;
  document.querySelector(".memo-tabs").inert = false;
  setMemoReadOnly(false);
  renderMemoLayout();
  refreshCreatePageButton();
});
