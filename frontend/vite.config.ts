import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 개발 중에는 브라우저의 API 요청을 로컬 Spring 서버로 전달한다.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8080",
      },
    },
  },
});
