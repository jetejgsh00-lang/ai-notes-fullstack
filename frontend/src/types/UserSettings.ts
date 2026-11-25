export interface UserSettings {
  userId: number;
  theme: "light" | "dark";
  shortcuts: string | null;
  updatedAt: string | null;
}
