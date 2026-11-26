import { useEffect } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { fetchSettings } from "../api/settingsApi";
//NavLink: 경로 이동 (useNavigate는 작업이 끝나고 이동하는 데에 더 잘맞음)
//Outlet: 현제 주소에 맞는 자식화면을 공통 메뉴 옆에 보여줌
export default function Layout() {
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

  return (
    <div className="workspace-layout">
      <aside className="workspace-sidebar">
        <nav aria-label="내 자료 매뉴">
          <ul>
            <li>
              <NavLink to="/mypage" end>
                내 자료
              </NavLink>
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
          </ul>
        </nav>
      </aside>
      <div className="workspace-content">
        <Outlet />
      </div>
    </div>
  );
}
