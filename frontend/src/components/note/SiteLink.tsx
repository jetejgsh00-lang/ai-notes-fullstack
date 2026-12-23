import { readSiteUrl } from "../../utils/noteBlocks";
import { ActionIcon } from "../IconButton";

// 검사를 통과한 웹 주소만 새 탭으로 열 수 있는 링크로 표시한다.
export default function SiteLink({ url }: { url: string }) {
  const href = readSiteUrl(url);
  if (!href) return null;

  return (
    <a className="note-site-link" href={href} target="_blank" rel="noopener noreferrer"
      title={href} onClick={(event) => event.stopPropagation()}>
      <ActionIcon icon="linkPage" />
      {url}
    </a>
  );
}
