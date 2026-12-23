// 회원별 화면 테마와 단축키 설정을 서버와 주고받는다.
export interface UserSettings {
  userId: number;
  theme: "light" | "dark" | "paper" | "gray";
  shortcuts: string | null;
  updatedAt: string | null;
}
