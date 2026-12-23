const fs = require("node:fs/promises");
const path = require("node:path");

const MAX_BYTES = 16 * 1024 * 1024;
const memoIdPattern = /^[0-9a-f-]{36}$/i;
const pngNamePattern = /^[0-9a-f-]{36}\.png$/i;

async function list(directory) {
  try {
    return await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function hasLegacyMemo(directory) {
  return !(await list(directory)).some((entry) => entry.name === ".main-deleted");
}

// 현재 계정의 메모와 제목, 캡처, 배치, 글자 서식을 하나의 백업으로 묶는다.
async function createWidgetSnapshot(directory, getMemoPaths) {
  let totalBytes = 0;
  async function read(file, encoding) {
    let handle;
    try {
      const info = await fs.lstat(file);
      if (!info.isFile()) return undefined;
      const estimated =
        encoding === "base64" ? Math.ceil(info.size / 3) * 4 : info.size;
      if (totalBytes + estimated > MAX_BYTES)
        throw new Error("메모 동기화 용량을 초과했어요.");

      handle = await fs.open(file, "r");
      const buffer = Buffer.alloc(info.size + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead !== info.size)
        throw new Error("메모 파일이 변경됐어요. 다시 시도해 주세요.");
      totalBytes += estimated;
      return buffer.subarray(0, bytesRead).toString(encoding);
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    } finally {
      await handle?.close();
    }
  }

  const entries = await list(path.join(directory, "memos"));
  const ids = [
    ...((await hasLegacyMemo(directory)) ? ["main"] : []),
    ...entries
      .filter((entry) => entry.isDirectory() && memoIdPattern.test(entry.name))
      .map((entry) => entry.name)
      .sort(),
  ];
  const memos = [];
  for (const id of ids) {
    const { textPath, imagesPath } = getMemoPaths(id);
    const imageEntries = await list(imagesPath);
    const images = [];
    for (const entry of imageEntries) {
      if (!entry.isFile() || !pngNamePattern.test(entry.name)) continue;
      const data = await read(path.join(imagesPath, entry.name), "base64");
      if (data !== undefined) images.push({ id: entry.name, data });
    }
    const text = (await read(textPath, "utf8")) ?? "";
    const title =
      (await read(
        path.join(path.dirname(textPath), "memo-title.txt"),
        "utf8",
      )) ?? "";
    const layoutData = await read(path.join(imagesPath, "layout.json"), "utf8");
    const imageIds = new Set(images.map(({ id }) => id));
    const layout = layoutData
      ? JSON.parse(layoutData).filter(({ imageId }) => imageIds.has(imageId))
      : [];
    const formatting = await read(textPath + ".format.json", "utf8");
    memos.push({ id, title, text, images, layout, ...(formatting ? { formatting } : {}) });
  }

  const snapshot = Buffer.from(JSON.stringify({ format: 1, memos }), "utf8");
  if (snapshot.length > MAX_BYTES)
    throw new Error("메모 동기화 용량을 초과했어요.");
  return snapshot;
}
//서버에서 받은 메모묶음을 위젯이 검사
function validateWidgetSnapshot(bytes) {
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new Error("복원할 메모 데이터의 크기가 올바르지 않습니다.");
  }

  const snapshot = JSON.parse(Buffer.from(bytes).toString("utf8"));
  if (snapshot?.format !== 1 || !Array.isArray(snapshot.memos)) {
    throw new Error("지원하지 않는 메모 저장 형식입니다.");
  }

  const seenIds = new Set();

  for (const memo of snapshot.memos) {
    if (
      typeof memo?.id !== "string" ||
      (memo.id !== "main" && !memoIdPattern.test(memo.id)) ||
      seenIds.has(memo.id.toLowerCase()) ||
      typeof memo.title !== "string" ||
      typeof memo.text !== "string" ||
      (memo.formatting !== undefined && (typeof memo.formatting !== "string" ||
        Buffer.byteLength(memo.formatting) > 2_000_000 || !Array.isArray(JSON.parse(memo.formatting)))) ||
      !Array.isArray(memo.images) ||
      !Array.isArray(memo.layout)
    ) {
      throw new Error("복원할 메모의 탭의 형식이 올바르지 않습니다.");
    }

    seenIds.add(memo.id.toLowerCase());

    const imageIds = new Set();
    for (const image of memo.images) {
      if (
        typeof image?.id !== "string" ||
        !pngNamePattern.test(image.id) ||
        imageIds.has(image.id.toLowerCase()) ||
        typeof image.data !== "string"
      ) {
        throw new Error("복원할 캡처의 형식이 올바르지 않아요.");
      }
      const png = Buffer.from(image.data, "base64");
      const pngSignature = "89504e470d0a1a0a"; //png의 8바이트 표시
      if (
        png.toString("base64") !== image.data ||
        png.subarray(0, 8).toString("hex") !== pngSignature
      ) {
        throw new Error("복원할 캡처가 올바른 PNG 데이터가 아닙니다.");
      }

      imageIds.add(image.id.toLowerCase());
    }
    // 배치 정보는 같은 메모에 포함된 캡처만 가리킬수있다.
    if (
      !memo.layout.every(
        (item) =>
          typeof item?.imageId === "string" &&
          imageIds.has(item.imageId.toLowerCase()) &&
          Number.isSafeInteger(item.afterParagraph) &&
          item.afterParagraph >= 0,
      )
    ) {
      throw new Error("복원할 캡처의 위치 정보가 올바르지 않습니다.");
    }
  }

  return snapshot;
}
// 검증된 백업을 임시 폴더에 풀어 기존 메모를 교체할 준비를 한다.
async function stageWidgetSnapshot(bytes, accountDirectory) {
  const { memos } = validateWidgetSnapshot(bytes);
  const parent = path.dirname(accountDirectory);

  await fs.mkdir(parent, { recursive: true });
  const staging = await fs.mkdtemp(path.join(parent, "restore-"));

  try {
    if (!memos.some(({ id }) => id === "main")) {
      await fs.writeFile(path.join(staging, ".main-deleted"), "");
    }
    for (const memo of memos) {
      const isMain = memo.id === "main";
      const directory = isMain
        ? staging
        : path.join(staging, "memos", memo.id.toLowerCase());

      const imagesDirectory = path.join(
        directory,
        isMain ? "memo-images" : "images",
      );
      await fs.mkdir(imagesDirectory, { recursive: true });

      await fs.writeFile(path.join(directory, "memo.txt"), memo.text, "utf8");
      if (memo.formatting) {
        await fs.writeFile(path.join(directory, "memo.txt.format.json"), memo.formatting, "utf8");
      }
      await fs.writeFile(
        path.join(directory, "memo-title.txt"),
        memo.title,
        "utf8",
      );

      for (const image of memo.images) {
        const filename = image.id.toLowerCase();
        await fs.writeFile(
          path.join(imagesDirectory, filename),
          Buffer.from(image.data, "base64"),
        );
      }

      // 캡처 파일 이름과 배치에 쓰는 이름을 같은 형태로 맞춘다.
      const layout = memo.layout.map(({ imageId, afterParagraph }) => ({
        imageId: imageId.toLowerCase(),
        afterParagraph,
      }));
      await fs.writeFile(
        path.join(imagesDirectory, "layout.json"),
        JSON.stringify(layout),
        "utf8",
      );
    }

    return staging;
  } catch (error) {
    // 복원 준비에 실패하면 이번에 만든 임시 폴더만 정리한다.
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}
async function restoreWidgetSnapshot(bytes, accountDirectory) {
  // 서버 메모를 임시 폴더에 모두 쓴 다음 기존 파일을 옮긴다.
  const staging = await stageWidgetSnapshot(bytes, accountDirectory);
  const parent = path.dirname(accountDirectory);
  let backupPath = null;

  try {
    const backupDirectory = await fs.mkdtemp(path.join(parent, "backup-"));
    const target = path.join(backupDirectory, path.basename(accountDirectory));

    try {
      await fs.rename(accountDirectory, target);
      backupPath = target;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      // 이 PC에 아직 계정 폴더가 없다면 백업할 파일이 없다.
      await fs.rmdir(backupDirectory);
    }

    await fs.rename(staging, accountDirectory);
    return backupPath;
  } catch (error) {
    if (backupPath) {
      try {
        await fs.rename(backupPath, accountDirectory);
      } catch (rollbackError) {
        throw new Error(
          `기존 메모를 백업 폴더에 보관했어요. 위치: ${backupPath}`,
          {
            cause: rollbackError,
          },
        );
      }
    }

    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}

module.exports = {
  createWidgetSnapshot,
  hasLegacyMemo,
  validateWidgetSnapshot,
  stageWidgetSnapshot,
  restoreWidgetSnapshot,
}; //다른 파일에서 사용할 수 있도록 함수를 공개
