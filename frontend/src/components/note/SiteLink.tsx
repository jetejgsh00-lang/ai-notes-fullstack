import { readSiteUrl } from "../../utils/noteBlocks";
import { ActionIcon } from "../IconButton";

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
