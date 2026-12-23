import {
  createBrowserRouter,
  createRoutesFromElements,
  Link,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  useLocation,
} from "react-router-dom";
import Join from "./pages/member/Join";
import Login from "./pages/member/Login";
import PostList from "./pages/post/PostList";
import NoteDetail from "./pages/note/NoteDetail";
import NoteList from "./pages/note/NoteList";
import Layout from "./components/Layout";
import { AppErrorScreen } from "./components/AppErrorBoundary";
import Settings from "./pages/settings/Settings";
import AiUsage from "./pages/settings/AiUsage";
import Help from "./pages/Help";
import NoteTrash from "./pages/note/NoteTrash";
import NoteTrashDetail from "./pages/note/NoteTrashDetail";
import PostWrite from "./pages/post/PostWrite";
import PostDetail from "./pages/post/PostDetail";
import WidgetImport from "./pages/note/WidgetImport";

function SiteCopyright() {
  const { pathname } = useLocation();
  const show =
    pathname === "/login" ||
    pathname === "/join" ||
    pathname === "/posts" ||
    pathname.startsWith("/posts/");
  if (!show) return null;

  return <footer className="site-copyright">©AISTUDENTNOTE/KH</footer>;
}

// 현재 경로의 화면과 공통 하단 문구를 함께 표시한다.
function AppLayout() {
  return (
    <>
      <Outlet />
      <SiteCopyright />
    </>
  );
}

// React Router가 노트 저장 중의 페이지 이동을 보류할 수 있게 데이터 라우터를 사용한다.
const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<AppLayout />} errorElement={<AppErrorScreen />}>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/join" element={<Join />} />

      <Route element={<Layout />}>
        <Route path="/posts" element={<PostList />} />
        <Route path="/help" element={<Help />} />
        <Route path="/posts/write" element={<PostWrite />} />
        <Route path="/posts/:postId" element={<PostDetail />} />
        <Route path="/mypage">
          <Route index element={<NoteList />} />
          <Route path="write" element={<Navigate to="/mypage" replace />} />
          <Route path="widget-import" element={<WidgetImport />} />
          <Route path=":noteId" element={<NoteDetail />} />
          <Route path="settings" element={<Settings />} />
          <Route path="ai-usage" element={<AiUsage />} />
          <Route path="trash" element={<NoteTrash />} />
          <Route path="trash/:noteId" element={<NoteTrashDetail />} />
        </Route>
      </Route>
      <Route
        path="*"
        element={
          <main className="login-screen">
            <section className="login-card">
              <h1>페이지를 찾을 수 없어요</h1>
              <Link to="/posts">게시판으로 이동</Link>
            </section>
          </main>
        }
      />
    </Route>,
  ),
);

export default function App() {
  return <RouterProvider router={router} />;
}
