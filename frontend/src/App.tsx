import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Join from "./pages/member/Join";
import Login from "./pages/member/Login";
import PostList from "./pages/post/PostList";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/join" element={<Join />} />
        <Route path="/posts" element={<PostList />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
