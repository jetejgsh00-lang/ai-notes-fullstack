import type { ComponentPropsWithoutRef } from "react";

const iconPaths = {
  menu: "M4 6h16M4 12h16M4 18h16",
  collapse: "M4 5h16v14H4zM10 5v14m6-10-3 3 3 3",
  notes: "M4 5h6l2 3h8v11H4zM4 8h8",
  board: "M4 5h16v14H4zM8 9h8m-8 3h8m-8 3h5",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-5 2v4",
  signIn: "M13 4h6v16h-6M4 12h10m-4-4 4 4-4 4",
  signOut: "M11 4H5v16h6M9 12h11m-4-4 4 4-4 4",
  newNote: "M7 3h7l4 4v14H7zM14 3v5h4m-6 3v6m-3-3h6",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 4 5 5",
  folderAdd: "M3 19V5h6l2 3h10v11zM12 11v5m-2.5-2.5h5",
  selectTrash: "M3 5h8v8H3zm2 4 2 2 3-4m4 5h7m-6 0 1 8h4l1-8m-5-2h3",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6",
  close: "m6 6 12 12M18 6 6 18",
  switchBase: "M7 7h13m-4-4 4 4-4 4M17 17H4m4-4-4 4 4 4",
  closeSplit: "M3 5h18v14H3zM11 5v14m3-9 4 4m0-4-4 4",
  publish: "M4 11v9h16v-9M12 15V3m-4 4 4-4 4 4",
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
