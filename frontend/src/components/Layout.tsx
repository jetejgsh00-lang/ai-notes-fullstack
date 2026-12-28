import { isAxiosError } from "axios";
import useWidgetNavigation from "../hooks/useWidgetNavigation";
import BoardTransitionLink from "./BoardTransitionLink";
import AnimatedNoteLogo from "./AnimatedNoteLogo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import type { Note } from "../types/Note";
import type { NoteCategory } from "../types/NoteCategory";

import { fetchSettings, syncWidgetTheme } from "../api/settingsApi";
import { getCurrentMember, lockWidgetAccount, logout } from "../api/memberApi";
import WidgetLogoutDialog from "./WidgetLogoutDialog";
import {
  fetchFavoriteNotes,
  fetchNoteCategories,
  fetchNotes,
} from "../api/noteApi";
import "./Layout.css";
import IconButton, { ActionIcon } from "./IconButton";
import NotePageIcon from "./note/NotePageIcon";
import NoteSearchDialog from "./note/NoteSearchDialog";
import { boardRooms, findBoardRoom } from "../utils/boardRooms";

const compactScreen = "(max-width: 640px)";

// 같은 브라우저를 쓰는 회원끼리 고정한 카테고리가 섞이지 않게 한다.
function pinnedCategoryKey(userId: number) {
  return `ai-notes-sidebar-category-${userId}`;
}

// 상위 링크는 바로 이동하고, 옆의 화살표는 터치·키보드로 하위 목록만 여닫는다.
function SidebarGroup({ id, label, link, current, children }: {
  id: string;
  label: string;
  link: ReactNode;
  current: boolean;
  children: ReactNode;
}) {
  const { key } = useLocation();
  const [choice, setChoice] = useState<{ key: string; open: boolean }>();
  const [hover, setHover] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const expanded = choice?.key === key ? choice.open : current || hover || keyboard;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function preview(visible: boolean) {
    window.clearTimeout(timer.current);
    // 마우스가 아래 항목으로 이동하는 도중에 목록이 바로 접히지 않게 한다.
    timer.current = window.setTimeout(() => setHover(visible), visible ? 160 : 400);
  }

  if (!children) return <li>{link}</li>;
  return (
    <li className="sidebar-menu-trigger"
      data-current={current}
      onPointerEnter={event => {
        if (event.pointerType === "mouse" && window.matchMedia("(hover: hover)").matches) {
          if (!current && choice?.open === false) setChoice(undefined);
          preview(true);
        }
      }}
      onPointerLeave={() => preview(false)}
      onFocus={event => {
        if (event.target.matches(":focus-visible")) setKeyboard(true);
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboard(false);
      }}
      onKeyDown={event => {
        // 모바일에서는 전체 메뉴가 Escape를 처리한다.
        if (event.key !== "Escape" || !expanded || window.matchMedia(compactScreen).matches) return;
        event.preventDefault();
        setChoice({ key, open: false });
        toggle.current?.focus();
      }}
    >
      <div className="sidebar-group-header">
        {link}
        <button ref={toggle} type="button" className="sidebar-disclosure"
          aria-expanded={expanded} aria-controls={id}
          aria-label={`${label} 목록 ${expanded ? "접기" : "펼치기"}`}
          onClick={() => setChoice({ key, open: !expanded })}>
          <ActionIcon icon="chevronRight" />
        </button>
      </div>
      <div id={id} className="sidebar-menu-reveal" inert={!expanded}>
        {children}
      </div>
    </li>
  );
}

function SidebarNoteLink({
  id,
  userId,
  title,
  favorite = false,
}: {
  id: number;
  userId: number;
  title: string;
  favorite?: boolean;
}) {
  const label = title.trim() || "제목 없음";
  const [preview, setPreview] = useState<{
    left: number;
    top: number;
    width: number;
  }>();

  // 메뉴 폭을 넘어가는 자료 제목은 전체 내용을 따로 보여 준다.
  function showFullTitle(link: HTMLAnchorElement) {
    if (link.scrollWidth <= link.clientWidth) return;
    const rect = link.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    setPreview({
      left: Math.min(rect.right + 8, window.innerWidth - width - 12),
      top: Math.max(
        64,
        Math.min(rect.top + rect.height / 2, window.innerHeight - 64),
      ),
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
        {favorite && (
          <span className="sidebar-favorite-star" aria-hidden="true">
            ★
          </span>
        )}
        <NotePageIcon noteId={id} userId={userId} />
        {label}
      </NavLink>
      {preview &&
        createPortal(
          <span
            aria-hidden="true"
            className="sidebar-note-title-preview"
            style={preview}
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  );
}

//NavLink: 경로 이동 (useNavigate는 작업이 끝나고 이동하는 데에 더 잘맞음)
// Outlet은 현재 경로의 화면을 공통 메뉴 옆에 표시한다.
export default function Layout() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const boardRoomId = pathname === "/posts"
    ? findBoardRoom(new URLSearchParams(search).get("room"))?.id
    : undefined;
  const isBoardPage = pathname === "/posts" || pathname.startsWith("/posts/");
  const boardIsCurrent = !boardRoomId && isBoardPage;
  const usesReadingSurface =
    isBoardPage || pathname === "/mypage" || /^\/mypage\/\d+\/?$/.test(pathname);
  const sidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = sidebar.current;
    if (!element) return;

    const updateHeight = () => {
      element.style.setProperty("--workspace-sidebar-height", `${element.offsetHeight}px`);
    };
    const observer = new ResizeObserver(updateHeight);
    observer.observe(element);
    updateHeight();
    return () => observer.disconnect();
  }, []);

  // 좁은 화면에서는 본문을 덮는 메뉴를 사용하고, 데스크톱의 접힘 상태는 유지한다.
  const [compact, setCompact] = useState(() => window.matchMedia(compactScreen).matches);
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuOpen = compact ? drawerOpen : desktopOpen;

  useEffect(() => {
    const media = window.matchMedia(compactScreen);
    const change = () => {
      setCompact(media.matches);
      setDrawerOpen(false);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  function closeDrawer() {
    setDrawerOpen(false);
    document.getElementById("workspace-menu-toggle")?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!drawerOpen) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) closeDrawer();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [drawerOpen]);

  const [memberId, setMemberId] = useState<number | null | undefined>(
    undefined,
  );
  useWidgetNavigation(memberId);
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false);
  const privatePage = /^\/mypage(?:\/|$)/i.test(pathname) || /^\/posts\/write\/?$/i.test(pathname);
  const signedIn = memberId === undefined ? null : memberId !== null;
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutChoice, setShowLogoutChoice] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  function openSearch() {
    setSearchOpen(true);
  }
  const [logoutError, setLogoutError] = useState("");
  //표시할자료
  const [sidebarNotes, setSidebarNotes] = useState<Note[]>([]);
  //즐겨찾기목록
  const [favoriteNotes, setFavoriteNotes] = useState<Note[]>([]);
  const [pinnedCategory, setPinnedCategory] = useState<NoteCategory | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    getCurrentMember(controller.signal)
      .then((member) => {
        if (!controller.signal.aborted) setMemberId(member.id);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (isAxiosError(cause) && [401, 403].includes(cause.response?.status ?? 0)) {
          setMemberId(null);
        } else {
          setSessionCheckFailed(true);
        }
      });
    return () => controller.abort();
  }, []);

  async function handleLogout(choice: "keep" | "hide") {
    // 숨기기를 선택했을 때만 로그인 세션이 끝나기 전에 위젯을 잠근다.
    if (loggingOut) return;

    setShowLogoutChoice(false);
    setLoggingOut(true);
    setLogoutError("");

    try {
      if (choice === "hide") await lockWidgetAccount();
      await logout();
      navigate("/login", { replace: true });
    } catch {
      setLogoutError("로그아웃하지 못했습니다. 메모장 상태를 확인해 주세요.");
    } finally {
      setLoggingOut(false);
    }
  }

  // 고정한 카테고리를 다음 방문에도 먼저 표시할 수 있도록 기억한다.
  function pinCategory(category: NoteCategory | null) {
    if (category) {
      localStorage.setItem(
        pinnedCategoryKey(category.userId),
        String(category.id),
      );
    } else if (pinnedCategory) {
      localStorage.removeItem(pinnedCategoryKey(pinnedCategory.userId));
    }
    setPinnedCategory(category);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchNoteCategories(controller.signal)
      .then((categories) => {
        if (controller.signal.aborted) return;
        setPinnedCategory(
          (current) =>
            current ??
            categories.find(
              (category) =>
                localStorage.getItem(pinnedCategoryKey(category.userId)) ===
                String(category.id),
            ) ??
            null,
        );
      })
      .catch(() => {
        // 로그인 전에는 개인 카테고리 메뉴를 표시하지 않는다.
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const root = document.documentElement;
    const previousTheme = root.dataset.theme;

    fetchSettings()
      .then(({ theme }) => {
        if (active && root.dataset.theme === previousTheme) {
          root.dataset.theme = theme;
          void syncWidgetTheme(theme);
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
  const pinnedNotes = pinnedCategory
    ? sidebarNotes.filter((note) => note.categoryId === pinnedCategory.id)
    : [];
  const pinnedNoteIds = new Set(pinnedNotes.map((note) => note.id));
  const regularNotes = sidebarNotes
    .filter(
      (note) =>
        note.parentNoteId === null &&
        !favoriteIds.has(note.id) &&
        !pinnedNoteIds.has(note.id),
    )
    .slice(0, 4);
  const currentNote = sidebarNotes.find((note) => pathname === `/mypage/${note.id}`);
  const showCurrentNote = currentNote && !favoriteIds.has(currentNote.id) &&
    !pinnedNoteIds.has(currentNote.id) && !regularNotes.some((note) => note.id === currentNote.id);
  const hasNotes = Boolean(currentNote || favoriteNotes.length || pinnedCategory || regularNotes.length);

  return (
    <div className="workspace-layout" data-menu-open={menuOpen}>
      <IconButton
        id="workspace-menu-toggle"
        icon={menuOpen ? "collapse" : "menu"}
        label={menuOpen ? "메뉴 접기" : "메뉴 열기"}
        className="workspace-menu-toggle"
        aria-expanded={menuOpen}
        aria-controls="workspace-navigation"
        onClick={(event) => {
          if (compact) {
            event.currentTarget.focus({ preventScroll: true });
            setDrawerOpen(open => !open);
          } else {
            setDesktopOpen(open => !open);
          }
        }}
      />
      {drawerOpen && <div className="workspace-menu-backdrop" aria-hidden="true" onClick={closeDrawer} />}
      <aside
        ref={sidebar}
        className="workspace-sidebar"
        inert={!menuOpen}
        onClick={(event) => {
          if (
            drawerOpen &&
            event.target instanceof Element &&
            event.target.closest('a, button[aria-haspopup="dialog"]') &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            !event.altKey
          )
            closeDrawer();
        }}
      >
        <BoardTransitionLink
          className="workspace-board-logo-link"
          label="게시글 목록"
        >
          <AnimatedNoteLogo variant="pencil" relaxed />
        </BoardTransitionLink>
        <nav id="workspace-navigation" aria-label="공통 메뉴">
          <ul>
            {signedIn && (
              <li>
                <button
                  type="button"
                  className="workspace-nav-link workspace-logout"
                  aria-haspopup="dialog"
                  onClick={openSearch}
                >
                  <ActionIcon icon="search" />
                  자료 검색
                </button>
              </li>
            )}
            <SidebarGroup id="sidebar-notes" label="내 자료" current={Boolean(currentNote)}
              link={
                <NavLink className="workspace-nav-link" to="/mypage" end>
                  <ActionIcon icon="notes" />내 자료
                </NavLink>
              }>
              {hasNotes && (
                <ul className="sidebar-notes">
                  {showCurrentNote && (
                    <li className="sidebar-note-group">
                      <SidebarNoteLink id={currentNote.id} userId={currentNote.userId} title={currentNote.title} />
                    </li>
                  )}
                  {favoriteNotes.length > 0 && (
                    <li className="sidebar-note-group">
                      <span className="sidebar-note-label">즐겨찾기</span>
                      <ul aria-label="즐겨찾기 자료">
                        {favoriteNotes.map((note) => (
                          <li key={note.id}>
                            <SidebarNoteLink
                              id={note.id}
                              userId={note.userId}
                              title={
                                sidebarNotes.find((item) => item.id === note.id)
                                  ?.title ?? note.title
                              }
                              favorite
                            />
                          </li>
                        ))}
                      </ul>
                    </li>
                  )}
                  {pinnedCategory && (
                    <li className="sidebar-note-group">
                      <span className="sidebar-note-label">
                        {pinnedCategory.name}
                      </span>
                      {pinnedNotes.length > 0 ? (
                        <ul aria-label={`${pinnedCategory.name} 자료`}>
                          {pinnedNotes.map((note) => (
                            <li key={note.id}>
                              <SidebarNoteLink
                                id={note.id}
                                userId={note.userId}
                                title={note.title}
                              />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="sidebar-note-label">
                          분류된 자료가 없어요
                        </span>
                      )}
                    </li>
                  )}
                  {regularNotes.length > 0 && (
                    <li className="sidebar-note-group">
                      <span className="sidebar-note-label">일반 자료</span>
                      <ul aria-label="일반 자료">
                        {regularNotes.map((note) => (
                          <li key={note.id}>
                            <SidebarNoteLink
                              id={note.id}
                              userId={note.userId}
                              title={note.title}
                            />
                          </li>
                        ))}
                      </ul>
                    </li>
                  )}
                </ul>
              )}
            </SidebarGroup>
            <SidebarGroup id="sidebar-rooms" label="공용 게시판" current={Boolean(boardRoomId)}
              link={
                <Link className="workspace-nav-link" to="/posts" aria-current={boardIsCurrent ? "page" : undefined}>
                  <ActionIcon icon="board" />
                  공용 게시판
                </Link>
              }>
              <ul className="sidebar-rooms" aria-label="게시판 방">
                {boardRooms.map((room) => (
                  <li key={room.id}>
                    <Link
                      className="workspace-nav-link"
                      to={`/posts?room=${room.id}`}
                      aria-current={boardRoomId === room.id ? "page" : undefined}
                    >
                      <ActionIcon icon={room.icon} />
                      {room.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </SidebarGroup>
            <li>
              <NavLink className="workspace-nav-link" to="/mypage/settings">
                <ActionIcon icon="settings" />
                환경설정
              </NavLink>
            </li>
            <li>
              <NavLink className="workspace-nav-link" to="/mypage/trash">
                <ActionIcon icon="trash" />
                휴지통
              </NavLink>
            </li>
            <li>
              <NavLink className="workspace-nav-link" to="/help">
                <ActionIcon icon="help" />
                도움말
              </NavLink>
            </li>
            <li>
              <NavLink className="workspace-nav-link" to="/mypage/ai-usage">
                <ActionIcon icon="sparkles" />
                AI 사용량
              </NavLink>
            </li>
            {signedIn !== null && (
              <li>
                {signedIn ? (
                  <button
                    type="button"
                    className="workspace-nav-link workspace-logout"
                    disabled={loggingOut}
                    onClick={() => setShowLogoutChoice(true)}
                  >
                    <ActionIcon icon="signOut" />
                    {loggingOut ? "로그아웃 중…" : "로그아웃"}
                  </button>
                ) : (
                  <NavLink className="workspace-nav-link" to="/login">
                    <ActionIcon icon="signIn" />
                    로그인
                  </NavLink>
                )}
                {logoutError && <p role="alert">{logoutError}</p>}
              </li>
            )}
          </ul>
        </nav>
      </aside>
      {/* 선택창 */}
      {showLogoutChoice && (
        <WidgetLogoutDialog
          onChoose={(choice) => void handleLogout(choice)}
          onCancel={() => setShowLogoutChoice(false)}
        />
      )}

      <div className="workspace-content" inert={drawerOpen} data-reading-surface={usesReadingSurface || undefined}>
        {searchOpen && (
          <NoteSearchDialog onClose={() => setSearchOpen(false)} />
        )}
        {privatePage && signedIn === false ? (
          <Navigate to="/login" replace />
        ) : privatePage && signedIn === null ? (
          sessionCheckFailed ? (
            <div role="alert">
              <p>로그인 상태를 확인하지 못했어요.</p>
              <button type="button" onClick={() => window.location.reload()}>다시 시도</button>
            </div>
          ) : (
            <p role="status">로그인 상태 확인 중…</p>
          )
        ) : (
          <Outlet
            context={{
              signedIn,
              openSearch,
              memberId,
              sidebarNotes,
              setSidebarNotes,
              favoriteNotes,
              setFavoriteNotes,
              pinnedCategory,
              pinCategory,
            }}
          />
        )}
      </div>
    </div>
  );
}
