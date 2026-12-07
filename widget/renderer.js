//메모불러오기, 자동 저장연결
const memo = document.getElementById("memo");
let saveQueue = Promise.resolve();

async function loadMemo() {
  memo.readOnly = true;

  try {
    memo.value = await window.memoApi.load();
    memo.readOnly = false;
  } catch (error) {
    console.error("메모를 불러오지 못했어요.", error);
  }
}

function saveMemo(text) {

  //연속입력 저장
  saveQueue = saveQueue
    .then(() => window.memoApi.save(text));
  const saved = saveQueue;
  saveQueue = saved.catch((error) => console.error("메모를 저장하지 못했어요.", error));
  return saved;
}

memo.addEventListener("input", () => {
  saveMemo(memo.value);
});

const foldButton = document.getElementById("memo-fold");
const memoHandle = foldButton.parentElement;
let logoDrag;
memoHandle.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button") === document.getElementById("memo-hide")) return;
  if (event.button !== 0) return;
  logoDrag = { id: event.pointerId, x: event.screenX, y: event.screenY, moved: false };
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

memoHandle.addEventListener("pointercancel", () => { logoDrag = undefined; });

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

document.getElementById("memo-hide").addEventListener("click", async () => {
  const status = document.getElementById("memo-status");
  status.textContent = "";
  try {
    await window.memoApi.hide();
  } catch {
    status.textContent = "포스트잇을 숨기지 못했어요.";
  }
});

const loaded = loadMemo();
window.memoApi.onAppend(async (text) => {
  await loaded;
  if (memo.readOnly) throw new Error("메모를 아직 불러오지 못했어요.");
  memo.value = memo.value.trim() ? memo.value.trimEnd() + "\n\n" + text : text;
  await saveMemo(memo.value);
});
