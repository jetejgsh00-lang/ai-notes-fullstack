import "../settings.css";
import "../help.css";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ActionIcon } from "../components/IconButton";

// 화면별 사용법과 편집기 조작 방법을 한곳에서 안내한다.
export default function Help() {
  const { hash } = useLocation();

  useEffect(() => {
    if (hash.startsWith("#help-")) {
      document.getElementById(hash.slice(1))?.scrollIntoView();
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
            <strong>프롬프트로 저장 위치 지정하기</strong>
            <span>‘이 내용을 쉽게 정리해서 내 자료 / Java / Spring 아래에 로그인 흐름이라는 페이지로 저장해 줘’처럼 요청해요. 초안에서 제목과 본문을 확인하고 저장할 상위 페이지를 고르세요. 같은 경로가 여러 개면 수정일을 비교하거나 상위 페이지를 열어 확인할 수 있어요. 경로를 찾지 못하면 ‘내 자료에서 찾기’로 검색해 고르세요.</span>
          </li>
          <li>
            <strong>이미지 만들기</strong>
            <span>AI 노트의 ‘이미지’에서 설명과 스타일, 화면 비율을 정하고 ‘이미지 생성’을 눌러요. Gemini 유료 기능으로 생성할 때마다 비용이 들어요. 미리보기에서 ‘본문 끝에 넣기’를 누르면 같은 그림이 이미지 블록으로 추가돼요. Ctrl+Z로 삽입을 되돌릴 수 있어요.</span>
          </li>
          <li>
            <strong>삽화가 있는 페이지 만들기</strong>
            <span>페이지를 정리해 달라는 요청에 ‘설명에 맞는 그림 하나 만들어서 넣어 줘’를 덧붙여요. 삽화와 본문을 미리 본 뒤 저장하면 새 페이지에 이미지 블록이 생겨요. 이미지 생성에 실패하면 초안에서 이유를 확인하고 텍스트만 저장할 수 있어요.</span>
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
            <strong>저장된 질문과 답변 보기</strong>
            <span>AI 노트에서 ‘프롬프트 기록’을 펼치면 현재 자료에 저장한 요청과 답변을 날짜와 함께 볼 수 있어요.</span>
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
          <li><strong>PDF 내보내기</strong><span>자료 상단의 ‘PDF 내보내기’를 누르고, 브라우저 인쇄 창에서 ‘PDF로 저장’을 선택해요.</span></li>
          <li><strong>게시판에 올리기</strong><span>자료 화면 상단에서 ‘게시판에 올리기’를 눌러 게시글 작성을 시작해요.</span></li>
        </ul>
      </section>


      <section className="settings-section" aria-labelledby="help-widget">
        <h2 id="help-widget"><ActionIcon icon="stickyNote" />포스트잇 위젯</h2>
        <ul>
          <li>
            <strong>켜기와 텍스트 보내기</strong>
            <span>Windows에서 위젯 앱을 실행하고 <Link to="/mypage/settings">환경설정</Link>에서 ‘포스트잇 사용’을 켜요. 노트에서 텍스트를 드래그한 뒤 선택 메뉴에서 포스트잇으로 보낼 수 있어요.</span>
          </li>
          <li>
            <strong>메모 탭과 캡처</strong>
            <span>위젯의 +로 메모 탭을 추가하고, 탭을 밖으로 끌어 별도 창으로 열 수 있어요. 캡처를 붙여넣으면 현재 탭에 저장돼요. 메모나 캡처를 노트로 정리하고 싶으면 ‘AI로 페이지 만들기’를 눌러 결과를 확인한 뒤 저장 위치를 고르세요.</span>
          </li>
          <li>
            <strong>포스트잇 정리 모드</strong>
            <span>‘AI로 페이지 만들기’에서 기본값인 표준은 캡처의 긴 변을 최대 1,600px로 줄여 핵심과 맥락을 정리해요. 빠르게 요점만 보려면 절약(최대 1,024px), 작은 글씨나 오류 코드를 확인하려면 상세(원본)를 선택하세요. 저장하는 캡처는 모든 모드에서 원본을 유지해요.</span>
          </li>
          <li>
            <strong>이 PC 저장과 서버 저장</strong>
            <span>메모와 캡처는 연결된 계정별로 이 PC에 저장돼요. 환경설정에서 ‘서버에 지금 저장’으로 백업하고, ‘서버에서 불러오기’로 복원할 수 있어요. 복원할 때는 현재 PC의 메모를 먼저 백업해요.</span>
          </li>
          <li>
            <strong>로그아웃할 때</strong>
            <span>‘메모장 유지’를 선택하면 지금 메모가 화면에 계속 보이고, ‘메모장 숨기기’를 선택하면 창을 숨겨요.</span>
          </li>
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
          <li><strong>화면과 분할 보기</strong><span>밝은 화면, 어두운 화면, 종이 노트, 회색 화면 테마와 두 번째 자료를 열 위치를 설정해요. 포스트잇이 실행 중이면 위젯에도 같은 테마가 적용돼요.</span></li>
          <li><strong>AI 설정</strong><span>Gemini API 키를 등록하거나 삭제해요. ‘Enter로 AI 요청 전송’을 켜면 Enter로 보내고 Shift+Enter로 줄바꿈해요.</span></li>
        </ul>
      </section>
    </main>
  );
}
