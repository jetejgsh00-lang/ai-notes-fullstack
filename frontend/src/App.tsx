import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Join from "./pages/member/Join";
import Login from "./pages/member/Login";
import PostList from "./pages/post/PostList";
import NoteDetail from "./pages/note/NoteDetail";
import NoteList from "./pages/note/NoteList";
import NoteWrite from "./pages/note/NoteWrite";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/join" element={<Join />} />
        <Route path="/posts" element={<PostList />} />
        <Route path="/mypage" element={<NoteList />} />
        <Route path="/mypage/write" element={<NoteWrite />} />
        <Route path="/mypage/:noteId" element={<NoteDetail />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
