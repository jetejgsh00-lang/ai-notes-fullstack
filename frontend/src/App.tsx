import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import Join from "./pages/member/Join";
import Login from "./pages/member/Login";
import PostList from "./pages/post/PostList";
import NoteDetail from "./pages/note/NoteDetail";
import NoteList from "./pages/note/NoteList";
import Layout from "./components/Layout";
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

// 로그인, 게시판과 내 자료의 화면 경로를 연결한다.
function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/join" element={<Join />} />

        <Route element={<Layout />}>
          <Route path="/posts" element={<PostList />} />
          <Route path="/help" element={<Help />} />
          <Route path="/posts/write" element={<PostWrite />} />
          <Route path="/posts/:postId" element={<PostDetail />} />
          {/*자식*/}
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
      </Routes>
      <SiteCopyright />
    </BrowserRouter>
  );
}

export default App;
