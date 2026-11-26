import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Join from "./pages/member/Join";
import Login from "./pages/member/Login";
import PostList from "./pages/post/PostList";
import NoteDetail from "./pages/note/NoteDetail";
import NoteList from "./pages/note/NoteList";
import Layout from "./components/Layout";
import Settings from "./pages/settings/Settings";
import TiptapTest from "./components/note/TiptapTest";
import NoteTrash from "./pages/note/NoteTrash";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/join" element={<Join />} />
        <Route path="/posts" element={<PostList />} />

        <Route path="/mypage" element={<Layout />}>
          {/*자식*/}
          <Route index element={<NoteList />} />
          <Route path="write" element={<Navigate to="/mypage" replace />} />
          <Route path=":noteId" element={<NoteDetail />} />
          <Route path="settings" element={<Settings />} />
          <Route path="trash" element={<NoteTrash />} />
        </Route>
        <Route path="/editor-test" element={<TiptapTest />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
