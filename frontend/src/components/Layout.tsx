import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, Outlet } from "react-router-dom";
import type { Note } from "../types/Note";

import { fetchSettings } from "../api/settingsApi";
import { fetchFavoriteNotes, fetchNotes } from "../api/noteApi";
import "./Layout.css";
function SidebarNoteLink({ id, title, favorite = false }: { id: number; title: string; favorite?: boolean }) {
  const label = title.trim() || "제목 없음";
  const [preview, setPreview] = useState<{ left: number; top: number; width: number }>();

  function showFullTitle(link: HTMLAnchorElement) {
    if (link.scrollWidth <= link.clientWidth) return;
    const rect = link.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    setPreview({
      left: Math.min(rect.right + 8, window.innerWidth - width - 12),
      top: Math.max(64, Math.min(rect.top + rect.height / 2, window.innerHeight - 64)),
      width,
    });
  }

  useEffect(() => {
    if (!preview) return;
    const hide = () => setPreview(undefined);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [preview]);

  return (
    <>
      <NavLink
        to={`/mypage/${id}`}
        end
        onMouseEnter={(event) => showFullTitle(event.currentTarget)}
        onMouseLeave={() => setPreview(undefined)}
        onFocus={(event) => showFullTitle(event.currentTarget)}
        onBlur={() => setPreview(undefined)}
        onClick={() => setPreview(undefined)}
      >
        {favorite && <span className="sidebar-favorite-star" aria-hidden="true">★</span>}
        {label}
      </NavLink>
      {preview && createPortal(
        <span aria-hidden="true" className="sidebar-note-title-preview" style={preview}>{label}</span>,
        document.body,
      )}
    </>
  );
}

//NavLink: 경로 이동 (useNavigate는 작업이 끝나고 이동하는 데에 더 잘맞음)
//Outlet: 현제 주소에 맞는 자식화면을 공통 메뉴 옆에 보여줌
export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(true);
  //표시할자료
  const [sidebarNotes, setSidebarNotes] = useState<Note[]>([]);
  //즐겨찾기목록
  const [favoriteNotes, setFavoriteNotes] = useState<Note[]>([]);

  useEffect(() => {
    let active = true;
    const root = document.documentElement;
    const previousTheme = root.dataset.theme;

    fetchSettings()
      .then(({ theme }) => {
        if (active && root.dataset.theme === previousTheme) {
          root.dataset.theme = theme;
        }
      })
      .catch(() => {
        // Keep the current theme if the settings cannot be loaded.
      });

    return () => {
      active = false;
    };
  }, []);

  //자료지정(사이드 메뉴바)
  useEffect(() => {
    let active = true;

    fetchNotes()
      .then((notes) => {
        if (active) setSidebarNotes(notes);
      })
      .catch(() => {
        if (active) setSidebarNotes([]);
      });

    return () => {
      active = false;
    };
  }, []);
  //즐찾
  useEffect(() => {
    const controller = new AbortController();

    fetchFavoriteNotes(controller.signal)
      .then((notes) => {
        if (!controller.signal.aborted) setFavoriteNotes(notes);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFavoriteNotes([]);
      });
    return () => controller.abort();
  }, []);

  const favoriteIds = new Set(favoriteNotes.map((note) => note.id));
  const regularNotes = sidebarNotes
    .filter((note) => note.parentNoteId === null && !favoriteIds.has(note.id))
    .slice(0, 4);

  return (
    <div className="workspace-layout" data-menu-open={menuOpen}>
      <aside className="workspace-sidebar">
        <button
          type="button"
          className="workspace-menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="workspace-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? "접기" : "메뉴"}
        </button>
        <nav
          id="workspace-navigation"
          aria-label="공통 메뉴"
          hidden={!menuOpen}
        >
          <ul>
            <li className="sidebar-notes-trigger">
              <NavLink to="/mypage" end>
                내 자료
              </NavLink>

              <ul className="sidebar-notes">
                {favoriteNotes.length > 0 && (
                  <li className="sidebar-note-group">
                    <span className="sidebar-note-label">즐겨찾기</span>
                    <ul aria-label="즐겨찾기 자료">
                      {favoriteNotes.map((note) => (
                        <li key={note.id}>
                          <SidebarNoteLink
                            id={note.id}
                            title={sidebarNotes.find((item) => item.id === note.id)?.title ?? note.title}
                            favorite
                          />
                        </li>
                      ))}
                    </ul>
                  </li>
                )}
                {regularNotes.length > 0 && (
                  <li className="sidebar-note-group">
                    <span className="sidebar-note-label">일반 자료</span>
                    <ul aria-label="일반 자료">
                      {regularNotes.map((note) => (
                        <li key={note.id}>
                          <SidebarNoteLink id={note.id} title={note.title} />
                        </li>
                      ))}
                    </ul>
                  </li>
                )}
              </ul>
            </li>
            <li>
              <NavLink to="/posts">공용 게시판</NavLink>
            </li>
            <li>
              <NavLink to="/mypage/settings">환경설정</NavLink>
            </li>
            <li>
              <NavLink to="/mypage/trash">휴지통</NavLink>
            </li>
            <li>
              <NavLink to="/login">로그인 화면</NavLink>
            </li>
          </ul>
        </nav>
      </aside>
      <div className="workspace-content">
        <Outlet
          context={{
            sidebarNotes,
            setSidebarNotes,
            favoriteNotes,
            setFavoriteNotes,
          }}
        />
      </div>
    </div>
  );
}
