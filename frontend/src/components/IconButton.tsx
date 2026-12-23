import type { ComponentPropsWithoutRef } from "react";

// 여러 버튼에서 공통으로 사용하는 SVG 경로를 아이콘 이름별로 관리한다.
const iconPaths = {
  textFont: "M4 19 10 5l6 14m-10-5h8m3 5 3-8 3 8m-5-3h4",
  textSize: "M5 6h14M12 6v13m-4 0h8M5 6v3m14-3v3",
  textColor: "M5 16 11 4l6 12m-10-4h8M4 21h16",
  textBold: "M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z",
  heading: "M5 5v14M15 5v14M5 12h10m3 7h3m-1.5 0v-6",
  codeBlock: "m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18",
  compactCode: "M3 6h18v12H3zM9 9l-3 3 3 3m6-6 3 3-3 3",
  attachFile: "M8 13l6.5-6.5a2 2 0 0 1 2.8 2.8l-8 8a3.5 3.5 0 0 1-5-5l8-8a5 5 0 0 1 7.1 7.1l-7 7",
  linkPage: "M10 13l4-4m-6 6-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 10a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1",
  table: "M3 4h18v16H3zM3 10h18M3 15h18M9 4v16m6-16v16",
  menu: "M4 6h16M4 12h16M4 18h16",
  collapse: "M4 5h16v14H4zM10 5v14m6-10-3 3 3 3",
  sparkles: "M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7zM19 14v6m-3-3h6M5 3v4M3 5h4",
  chevronRight: "m9 6 6 6-6 6",
  stickyNote: "M4 4h16v10l-6 6H4zM14 20v-6h6M8 8h8m-8 4h4",
  notes: "M4 5h6l2 3h8v11H4zM4 8h8",
  board: "M4 5h16v14H4zM8 9h8m-8 3h8m-8 3h5",
  chat: "M4 4h16v12H9l-5 4zM8 8h8m-8 4h8",
  help: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm-3-13a3 3 0 1 1 4.5 2.6C12.5 12 12 12.8 12 14m0 3h.01",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4",
  key: "M14 10a5 5 0 1 0-4 4l2 2h3v3h3l2 2 2-2-8-8M8 8h.01",
  signIn: "M13 4h6v16h-6M4 12h10m-4-4 4 4-4 4",
  signOut: "M11 4H5v16h6M9 12h11m-4-4 4 4-4 4",
  newNote: "M7 3h7l4 4v14H7zM14 3v5h4m-6 3v6m-3-3h6",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 4 5 5",
  folderAdd: "M3 19V5h6l2 3h10v11zM12 11v5m-2.5-2.5h5",
  selectTrash: "M3 5h8v8H3zm2 4 2 2 3-4m4 5h7m-6 0 1 8h4l1-8m-5-2h3",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6",
  restore: "M4 5v6h6M4 11a8 8 0 1 1 1 7",
  close: "m6 6 12 12M18 6 6 18",
  switchBase: "M7 7h13m-4-4 4 4-4 4M17 17H4m4-4-4 4 4 4",
  splitLeft: "M3 5h18v14H3zM12 5v14m5-11-3 4 3 4",
  splitRight: "M3 5h18v14H3zM12 5v14m-5-11 3 4-3 4",
  home: "m3 11 9-7 9 7M5 10v10h5v-5h4v5h5V10",
  history: "M3 5v6h6M3 11a9 9 0 1 1 2 7m7-11v5l3 2",
  expandWindow: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  collapseWindow: "M3 8h5V3m13 5h-5V3M8 21v-5H3m13 5v-5h5",
  closeSplit: "M3 5h18v14H3zM11 5v14m3-9 4 4m0-4-4 4",
  publish: "M4 11v9h16v-9M12 15V3m-4 4 4-4 4 4",
  pdfExport: "M5 3h9l5 5v13H5zM14 3v5h5M12 10v7m-3-3 3 3 3-3",
  star: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
} as const;

export function ActionIcon({ icon, filled = false }: {
  icon: keyof typeof iconPaths;
  filled?: boolean;
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[icon]} />
    </svg>
  );
}

type IconButtonProps = Omit<ComponentPropsWithoutRef<"button">, "children" | "title"> & {
  icon: keyof typeof iconPaths;
  label: string;
  filled?: boolean;
};

// 아이콘만 보이는 버튼도 기능을 알 수 있게 설명을 연결한다.
export default function IconButton({
  icon,
  label,
  filled = false,
  className,
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      className={className ? `icon-button ${className}` : "icon-button"}
      aria-label={label}
      title={label}
      data-icon-label={label}
      {...props}
    >
      <ActionIcon icon={icon} filled={filled} />
    </button>
  );
}
