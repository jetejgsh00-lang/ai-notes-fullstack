export interface UserSettings {
  userId: number;
  theme: "light" | "dark" | "paper" | "gray";
  shortcuts: string | null;
  updatedAt: string | null;
}
