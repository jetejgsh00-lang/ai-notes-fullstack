import { useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthLogoTransition from "./AuthLogoTransition";

export default function BoardTransitionLink({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [transitioning, setTransitioning] = useState(false);

  const openBoard = useCallback(() => {
    setTransitioning(false);
    void navigate("/posts");
  }, [navigate]);

  return (
    <>
      <Link
        to="/posts"
        className={className}
        aria-label={label}
        onClick={(event) => {
          // 보조 키를 누른 클릭은 브라우저의 새 탭 동작을 유지한다.
          if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
              event.metaKey || event.shiftKey || event.altKey || pathname === "/posts") return;
          event.preventDefault();
          setTransitioning(true);
        }}
      >
        {children}
      </Link>
      {transitioning && createPortal(
        <AuthLogoTransition label="게시글 목록으로 이동 중" pending={false} onComplete={openBoard} />,
        document.body,
      )}
    </>
  );
}
