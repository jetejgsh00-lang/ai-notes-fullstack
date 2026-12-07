import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ActionIcon } from "../components/IconButton";

export default function Help() {
  const { hash } = useLocation();

  useEffect(() => {
    if (hash === "#help-ai-note") {
      document.getElementById("help-ai-note")?.scrollIntoView();
    }
  }, [hash]);

  return (
    <main className="help-page">
      <h1 className="feature-page-title"><ActionIcon icon="help" />도움말</h1>

      <section className="settings-section" aria-labelledby="help-editor">
        <h2 id="help-editor"><ActionIcon icon="heading" />편집기 사용법</h2>
        <ul>
          <li>
            <strong>블록 추가</strong>
            <span>본문의 빈 줄에서 <kbd>/</kbd>를 입력해 제목, 표, 코드 블록, 하위 페이지 등을 추가해요.</span>
          </li>
          <li>
            <strong>사진 첨부</strong>
            <span>복사한 사진을 본문에서 <kbd>Ctrl</kbd> + <kbd>V</kbd>로 붙여넣거나, 사진 파일을 본문으로 끌어다 놓아요.</span>
          </li>
          <li>
            <strong>텍스트 서식과 블록 이동</strong>
            <span>텍스트를 드래그해 선택하면 글꼴과 색을 바꿀 수 있어요. 블록을 선택한 뒤에는 이동하거나 복사해서 다른 위치에 붙여넣을 수 있어요.</span>
          </li>
          <li>
            <strong>목차와 페이지 연결</strong>
            <span>오른쪽 목차 표시 위에 마우스를 올리고 제목을 눌러 이동해요. 블록 메뉴의 ‘기존 페이지 연결’로 내 자료끼리 연결할 수 있어요.</span>
          </li>
        </ul>
      </section>

      <section className="settings-section" aria-labelledby="help-ai-note">
        <h2 id="help-ai-note"><ActionIcon icon="notes" />AI 노트 사용법</h2>
        <ul>
          <li>
            <strong>AI 노트 열기</strong>
            <span><Link to="/mypage/settings">환경설정</Link>에서 Gemini API 키를 등록하고, 자료 오른쪽 아래의 A/N 로고를 눌러요.</span>
          </li>
          <li>
            <strong>요약·질문</strong>
            <span>빈 입력칸에서 ‘노트 전체 요약’을 눌러요. 본문을 드래그하면 ‘선택한 부분 요약’으로 바뀌어요. 답변을 바탕으로 더 묻고 싶으면 새 질문을 적고 ‘이어서 질문’을 눌러요.</span>
          </li>
          <li>
            <strong>답변 활용</strong>
            <span>답변을 분할 보기로 열거나 하위 페이지로 저장할 수 있어요. ‘현재 본문 바꾸기’는 노트 본문을 답변으로 교체해요.</span>
          </li>
          <li>
            <strong>노트 편집</strong>
            <span>‘선택한 글 아래에 비교 표를 넣어 줘’처럼 변경할 내용을 적고 ‘편집 제안 만들기’를 눌러요. 미리보기에서 확인한 뒤 ‘편집 제안 적용’을 누르면 노트에 반영돼요.</span>
          </li>
          <li>
            <strong>하위 페이지 만들기·연결하기</strong>
            <span>노트 편집에서 ‘새 하위 페이지를 만들고 제목은 “복습 노트”로 해 줘’처럼 요청해요. ‘페이지를 삽입해 줘’라고만 하면 새 페이지와 기존 페이지 중 선택할 수 있어요. 적용 후 ‘삽입 위치로 이동’이나 ‘새 페이지 열기’를 사용할 수 있어요.</span>
          </li>
          <li>
            <strong>퀴즈</strong>
            <span>‘퀴즈 만들기’를 누르면 현재 노트로 객관식 3문제가 만들어져요. 보기를 모두 고른 뒤 채점하면 정답과 해설을 볼 수 있어요.</span>
          </li>
          <li>
            <strong>요청 취소와 답변 초기화</strong>
            <span>응답을 기다리는 중에는 ‘요청 취소’를 누를 수 있어요. ‘답변 초기화’는 미리보기의 답변을 비워요.</span>
          </li>
        </ul>
      </section>

      <section className="settings-section" aria-labelledby="help-notes">
        <h2 id="help-notes"><ActionIcon icon="notes" /><Link to="/mypage">내 자료</Link></h2>
        <ul>
          <li><strong>검색과 분류</strong><span>제목이나 본문으로 자료를 찾고, 카테고리로 분류해요.</span></li>
          <li><strong>즐겨찾기와 분할 보기</strong><span>자주 보는 자료는 별표로 표시하고, 분할 보기로 두 자료를 나란히 열어요.</span></li>
          <li><strong>게시판에 올리기</strong><span>자료 화면 상단에서 ‘게시판에 올리기’를 눌러 게시글 작성을 시작해요.</span></li>
        </ul>
      </section>

      <section className="settings-section" aria-labelledby="help-board">
        <h2 id="help-board"><ActionIcon icon="board" /><Link to="/posts">공용 게시판</Link></h2>
        <ul>
          <li><strong>글 찾기</strong><span>질문방, 자료 공유방, 자유게시판 중 원하는 곳을 고르고 제목, 본문, 작성자로 검색해요.</span></li>
          <li><strong>글쓰기</strong><span>로그인한 뒤 게시글 목록 오른쪽의 ‘글쓰기’를 눌러 게시판 방을 선택하고 글을 등록해요.</span></li>
        </ul>
      </section>

      <section className="settings-section" aria-labelledby="help-trash">
        <h2 id="help-trash"><ActionIcon icon="trash" /><Link to="/mypage/trash">휴지통</Link></h2>
        <ul>
          <li><strong>복원과 영구 삭제</strong><span>삭제한 자료를 다시 꺼내거나 휴지통에서 영구 삭제해요.</span></li>
        </ul>
      </section>

      <section className="settings-section" aria-labelledby="help-settings">
        <h2 id="help-settings"><ActionIcon icon="settings" /><Link to="/mypage/settings">환경설정</Link></h2>
        <ul>
          <li><strong>화면과 이미지</strong><span>화면 테마와 노트 이미지 크기를 바꿔요.</span></li>
          <li><strong>AI 설정</strong><span>Gemini API 키를 등록해 자료에서 AI 요약을 사용해요.</span></li>
        </ul>
      </section>
    </main>
  );
}
