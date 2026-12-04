import { Link } from "react-router-dom";
import { ActionIcon } from "../components/IconButton";

export default function Help() {
  return (
    <main className="help-page">
      <h1>도움말</h1>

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
