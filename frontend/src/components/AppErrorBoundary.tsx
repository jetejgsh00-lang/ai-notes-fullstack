import { Component, type ReactNode } from "react";

export function AppErrorScreen() {
  return (
    <main className="login-screen">
      <section className="login-card" role="alert">
        <h1>화면을 표시하지 못했어요</h1>
        <button type="button" onClick={() => window.location.reload()}>
          다시 시도
        </button>
      </section>
    </main>
  );
}

// 하위 컴포넌트를 그리다가 오류가 나면 다시 시도 화면으로 전환한다.
export default class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <AppErrorScreen /> : this.props.children;
  }
}
