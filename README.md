# AI Notes

React·TypeScript 프런트엔드와 Spring Boot·MyBatis·MySQL 백엔드로 구성한 개인 학습 노트 프로젝트입니다. 노트 편집과 자동 저장, 하위 페이지, 카테고리 분류, 자료 검색, 휴지통, 공용 게시판을 제공합니다. 분할 보기에서는 두 자료를 따로 스크롤하며 블록을 옮길 수 있습니다.

## 로컬 실행

이 저장소의 `backend`, `frontend`, `widget`을 각각 실행합니다. 백엔드는 Java 21과 MySQL 8이 필요합니다. 프런트엔드와 위젯은 Node.js와 npm을 사용합니다.

1. MySQL에 빈 DB를 만드는 경우 `ai_notes_db`를 선택한 뒤 `backend/db/schema.sql`을 한 번 실행합니다. 기존 DB에는 전체 스키마를 다시 실행하지 않습니다.
2. MySQL 관리자 계정으로 `backend/db/create_app_user.sql`을 한 번 실행합니다. 백엔드 실행 환경에 `DB_USERNAME=ai_notes_app`과 생성된 비밀번호를 `DB_PASSWORD`로 설정합니다. Eclipse에서는 **Run Configurations → Environment**에서 지정합니다. 여러 로컬 설정이 필요하면 `backend/ai-notes-local.properties.example`을 복사해 Git에서 제외된 `backend/ai-notes-local.properties`에 값을 지정할 수 있습니다.
3. 백엔드 폴더에서 Windows는 `.\gradlew.bat bootRun`, macOS와 Linux는 `./gradlew bootRun`을 실행합니다. Eclipse로 실행할 때도 Working directory를 `backend`로 설정합니다. 백엔드는 기본 포트 8080을 사용합니다.
4. `frontend`에서 `npm ci`로 의존성을 설치한 뒤 `npm run dev`로 실행합니다. 브라우저에서 [AI Notes](http://localhost:5173/)를 엽니다.

백엔드를 시작하려면 AI API 키 저장에 사용할 서버 암호화 키가 필요합니다. `AI_NOTES_KEY_ENCRYPTION_KEY`를 환경 변수나 로컬 설정 파일에 지정합니다. 값은 Base64로 인코딩한 32바이트 키입니다. 새 키는 OpenSSL에서 `openssl rand -base64 32`로 만들 수 있습니다. 이미 저장된 Gemini 키가 있는 DB는 기존 암호화 키를 계속 사용합니다.

## 통합 사용량 이관

새 DB는 `backend/db/schema.sql`에 두 테이블이 포함됩니다. 기존 DB는 이전 백엔드의 요청을 마친 뒤 아래 방법 중 하나로 변경합니다. 원본 Gemini 기록은 유지하고 이미 복사한 ID는 다시 추가하지 않습니다. 과거에 기록하지 않은 토큰 수는 복원할 수 없습니다.

* **Flyway** — backend 디렉터리에서 별도 배포 계정의 `AI_NOTES_MIGRATION_USER`, `AI_NOTES_MIGRATION_PASSWORD`를 환경에 주입하고 `.\gradlew.bat migrateUsage` 또는 `./gradlew migrateUsage`를 실행합니다. DB 주소는 `DB_JDBC_URL`이며 기본값은 `jdbc:mysql://localhost:3306/ai_notes_db`입니다. 이 작업은 Eclipse의 로컬 properties 파일을 읽지 않습니다. 기존 스키마를 버전 0으로 등록하고 `ai_notes_schema_history`에 적용한 버전을 보관합니다. 배포 계정 환경 변수가 있는 Gradle bootRun에서는 실행 전에 마이그레이션을 적용합니다. 앱에는 DDL 권한이 필요 없습니다.
* **Workbench** — 관리자 연결에서 대상 DB를 선택하고 [사용량 이관 SQL](backend/db/migration/V1__ai_usage_events.sql)을 실행합니다. Eclipse 자체 실행은 Gradle의 사전 작업을 거치지 않습니다. 이후 Flyway를 도입해도 같은 기록이 중복되지 않습니다.
* **검증** — `.\gradlew.bat checkUsageMigration`은 별도 H2 메모리 DB에서 과거 데이터 보존과 재실행을 검사합니다.

### 내 사용량

로그인 후 **AI 사용량 → 내 사용량**에서 최근 7일, 월요일 시작 8주, 6개월을 한국 시간으로 확인합니다. 막대를 선택해 제공사별 요청 수와 입력·출력·총 토큰을 비교할 수 있습니다. 총 토큰은 제공사 응답을 사용하며 누락된 통계는 `—`로 표시합니다. 기능별로 기본 요약은 요약, 직접 입력한 질문과 후속 질문은 질문과 답변에 속합니다. 캐시는 재집계하지 않으며, 요약 비교는 실제 호출을 최대 두 건 기록합니다.

모델별 한도는 계정과 브라우저별로 설정합니다. 최근 60초 입력 토큰과 일일 요청 수가 설정값의 80%, 95%, 100%에 도달하면 각각 주의, 한도 임박, 한도 도달로 표시합니다. Gemini는 태평양 시간, Groq의 앱 내 기준은 한국 시간 자정으로 계산합니다. 다른 앱에서 같은 키로 보낸 요청은 포함되지 않습니다.

DB 저장에 실패하면 사용자 번호, 요청 식별자, 시각, 제공사·모델·기능 및 토큰 수만 `.data/ai-usage-pending`에 보관합니다. 단일 서버 기준으로 30초마다 최대 100개씩 재시도합니다. 앱을 재시작할 때 같은 작업 폴더를 사용하고 대기 폴더는 외부에 공개하지 마세요. 노트 원문, 응답, API 키는 이 기록에 포함하지 않습니다.

## Windows 포스트잇 위젯

위젯은 로컬 실행용입니다. 웹 개발 서버는 5173번, Spring Boot는 8080번 포트를 사용합니다.

Node.js와 npm이 필요합니다. 저장소 루트에서 터미널 두 개를 열어 각각 실행합니다.

**터미널 1 · 웹 프런트엔드**

```powershell
cd frontend
npm ci
npm run dev
```

노트와 환경설정 기능을 사용하려면 Spring Boot와 MySQL도 실행하세요. 포스트잇 연동은 Vite 개발 서버의 기본 주소인 `http://localhost:5173` 또는 `http://127.0.0.1:5173`에서 사용할 수 있습니다.

**터미널 2 · 데스크톱 위젯**

```powershell
cd widget
npm ci
npm start
```

`npm ci`로 Electron을 포함한 위젯 의존성을 설치합니다. 최초 실행 시 Windows에 브라우저에서 위젯을 열 수 있는 실행 링크가 등록됩니다.

- 트레이의 **A/N** 아이콘을 클릭하면 위젯을 열거나 숨길 수 있습니다. 아이콘이 보이지 않으면 작업 표시줄의 **숨겨진 아이콘 표시(^)**를 확인하세요.
- 웹 노트의 텍스트를 드래그하고 **포스트잇으로 보내기**를 선택하면 위젯의 기존 메모 아래에 추가됩니다.
- 위젯의 **A/N**은 클릭해서 접거나 펼치고 드래그해서 옮깁니다. 상단 빈 부분을 더블클릭하면 크기가 전환됩니다.
- **×**는 창을 숨깁니다. 트레이 아이콘을 우클릭해 **앱 종료**를 선택하면 완전히 종료됩니다. 웹 환경설정에서 **포스트잇 사용**을 다시 체크하고 브라우저의 열기 요청을 허용하면 위젯을 다시 실행할 수 있습니다.


### 계정별 메모와 서버 동기화

웹 로그인에 사용한 계정의 포스트잇을 위젯에 연결합니다. 계정별 메모와 캡처는 Windows의 `%APPDATA%\ai-notes-widget\accounts\<회원번호>`에 저장됩니다. 웹을 닫아도 위젯에서 메모를 편집할 수 있습니다. 웹 로그아웃 시 **메모장 유지**, **메모장 숨기기**, **취소**를 선택할 수 있습니다. 숨기기를 선택하면 저장 후 위젯이 잠깁니다.

1. 웹의 **환경설정 → 포스트잇 사용**을 켜고 현재 계정의 위젯을 엽니다.
2. **서버에 지금 저장**을 누르면 현재 계정의 메모 탭, 본문, 제목, 캡처와 배치를 서버에 저장합니다.
3. 다른 PC에서 같은 계정으로 로그인하고 **서버에서 불러오기 → 복원하기**를 누르면 서버 메모를 가져옵니다. 복원 전에 기존 PC 메모를 `accounts\backup-*` 폴더에 백업합니다.

서버 저장과 복원은 각각 버튼으로 실행합니다. 한 번에 최대 16 MiB를 전송할 수 있습니다. 서버에 더 최신 버전이 있으면 저장 요청을 거절합니다. 서버 메모를 불러오기 전에 현재 PC의 내용을 확인하세요.

#### 기존 DB에 동기화 테이블 추가

기존 MySQL 환경에서는 아래 SQL만 실행합니다. 새 DB는 [전체 스키마](backend/db/schema.sql)에 이 테이블이 포함되어 있습니다.

```sql
USE ai_notes_db;

CREATE TABLE IF NOT EXISTS widget_memo_sync (
    user_id BIGINT NOT NULL,
    version BIGINT NOT NULL DEFAULT 1,
    snapshot LONGBLOB NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_widget_memo_sync_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

`user_id`는 계정별 데이터, `snapshot`은 메모 묶음, `version`은 저장 충돌 확인에 사용합니다.

## 프런트엔드

소스는 [frontend/src](frontend/src)에 있습니다.

| 파일 | 역할 |
|---|---|
| `main.tsx` | React 앱을 브라우저에 렌더링하고 공통 스타일을 불러옵니다. |
| `App.tsx` | 로그인, 게시판, 내 자료, 휴지통 등 화면 경로를 설정합니다. |
| `App.css`, `index.css`, `theme.css` | 각각 화면 스타일, 전역 기본 스타일, 밝은·어두운 테마 색상 변수를 정의합니다. |
| `components/Layout.tsx`, `components/Layout.css` | 공통 사이드바와 펼침 애니메이션, 즐겨찾기·고정 카테고리·일반 자료 메뉴, 로그인 상태에 따른 로그아웃을 처리합니다. |
| `components/IconButton.tsx` | 기능별 SVG 아이콘, 버튼 접근성 이름과 설명을 제공합니다. |
| `components/note/NotePageIcon.tsx` | 자료별 아이콘 선택과 표시를 담당합니다. 선택값은 브라우저에 계정별로 저장합니다. |
| `components/note/NoteBreadcrumb.tsx` | 현재 자료의 상위 경로와 분할 보기 안에서의 상위 페이지 이동을 연결합니다. |
| `components/note/NoteEditor.tsx` | 슬래시 메뉴, 5단계 제목, 범위별 서식, 블록 선택·이동·삭제, 분할 패널 간 드래그를 처리합니다. |
| `components/note/ReadOnlyNoteBody.tsx` | 검색·공유 미리보기, 게시글 상세, 휴지통에서 텍스트·제목·표·사진 블록을 읽기 전용으로 표시합니다. |
| `components/note/RichNoteInput.tsx` | 본문을 편집하면서 선택 범위별 크기·색상·굵기를 표시합니다. |
| `components/note/FormattedNoteText.tsx` | 저장된 텍스트 범위 서식을 읽기 전용 화면에 표시합니다. |
| `components/note/NoteTableEditor.tsx` | 표 셀 편집, 행·열 추가, 열 이동, 전체 크기 변경과 제목 행·열을 처리합니다. |
| `components/note/TiptapTest.tsx` | 편집기 동작을 시험하는 별도 화면입니다. |
| `pages/member/Login.tsx`, `Join.tsx` | 로그인 상태 확인과 로그인·로그아웃, 로그인 완료 안내, 회원가입을 처리합니다. |
| `pages/post/PostList.tsx` | 공용 게시글의 검색·페이지 나누기·작성자·작성일 표시를 처리합니다. |
| `pages/post/PostWrite.tsx` | 새 게시글을 등록하고, 공유할 노트의 블록과 사진을 미리 보여줍니다. |
| `pages/post/PostDetail.tsx` | 게시글의 본문 블록과 작성자 정보, 댓글 목록과 댓글 등록을 표시하고 게시글의 수정·삭제를 처리합니다. |
| `pages/note/NoteList.tsx` | 최상위 자료 목록을 10개씩 표시하고, 카테고리 설정·분류, 자료 생성·삭제, 검색·미리보기·최근 검색어를 처리합니다. |
| `pages/note/NoteDetail.tsx` | 자동 저장, 하위 페이지, 실행 취소, 게시판 공유, 즐겨찾기와 분할 보기를 처리합니다. 분할 패널의 기준 자료 전환, 개별 스크롤, 블록 이동 후 화면 갱신을 담당합니다. |
| `pages/note/NoteWrite.tsx` | 별도 작성 폼 코드입니다. 현재 라우트에서는 새 자료를 생성한 뒤 상세 편집기를 바로 엽니다. |
| `pages/note/NoteTrash.tsx` | 휴지통 목록, 미리보기, 복원, 개별·선택 영구 삭제, 전체 비우기를 제공합니다. |
| `pages/note/NoteTrashDetail.tsx` | 휴지통 자료와 하위 페이지를 읽기 전용으로 열고 복원·영구 삭제 요청을 처리합니다. |
| `pages/settings/Settings.tsx` | 화면 테마와 분할 화면의 기본 좌우 위치를 설정합니다. |
| `api/axios.ts` | 공통 Axios 클라이언트와 API 기본 경로를 설정합니다. |
| `api/memberApi.ts`, `postApi.ts` | 각각 로그인·로그아웃·회원가입 요청과 게시글 조회·등록·수정·삭제 요청을 보냅니다. |
| `api/noteApi.ts` | 노트 조회·생성·수정, 이미지, 휴지통, 즐겨찾기, 카테고리 관리와 자료 간 블록 이동 요청을 보냅니다. |
| `api/searchHistoryApi.ts`, `settingsApi.ts` | 각각 검색 기록 조회·저장·삭제와 환경설정 조회·저장 요청을 보냅니다. |
| `types/Note.ts`, `NoteBlock.ts`, `UserSettings.ts` | 각각 노트 응답, 편집 블록 종류, 환경설정 응답의 타입을 정의합니다. |
| `types/NoteCategory.ts` | 카테고리 번호, 소유자, 이름, 생성 시각의 타입을 정의합니다. |
| `utils/noteTextFormats.ts` | 텍스트 범위를 나누고 서식을 적용하거나, 편집 시 서식 위치를 갱신합니다. |
| `utils/noteBlocks.ts` | 저장된 본문을 블록 배열로 읽고 유효성을 검사합니다. 필요하면 기본 텍스트 블록을 추가합니다. |

`frontend/index.html`은 앱을 붙이는 HTML 진입점입니다. `vite.config.ts`는 개발 서버와 API 프록시를 설정합니다. `package.json`은 의존성과 실행 명령을 선언하고 `package-lock.json`은 설치 버전을 고정합니다. `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`은 각각 TypeScript 설정 참조, 앱 컴파일, Vite 설정 컴파일을 담당합니다. `eslint.config.js`는 린트 규칙을 정의합니다. `frontend/README.md`는 Vite 템플릿 안내입니다.

`public/favicon.svg`와 `public/icons.svg`는 브라우저 아이콘과 SVG 아이콘 모음입니다. `src/assets/hero.png`, `react.svg`, `vite.svg`는 초기 템플릿에 포함된 이미지입니다.

## 백엔드

Java 소스는 [backend/src/main/java/org/cloud/notes](backend/src/main/java/org/cloud/notes)에 있습니다. HTTP 요청은 **Controller → Service → Mapper → MySQL** 순서로 처리합니다.

### 실행 및 설정

| 파일 | 역할 |
|---|---|
| `AinoteProjectApplication.java` | Spring Boot 애플리케이션을 시작합니다. |
| `config/DatabaseConfig.java` | 데이터 소스와 MyBatis 세션·매퍼 XML을 연결합니다. |
| `config/SecurityConfig.java` | 로그인 세션, 접근 권한, CSRF와 비밀번호 인코더를 설정합니다. |
| `config/AiConfig.java` | Gemini·Groq 클라이언트와 모델, 요청 길이 및 캡처 분석 출력 한도를 설정합니다. |
| `config/WebMvcConfig.java` | Spring MVC 공통 설정을 위한 클래스입니다. |
| `application.properties` | DB 연결, MyBatis 및 Spring 실행 속성을 설정합니다. |
| `build.gradle`, `settings.gradle` | 각각 Gradle 의존성·빌드 작업과 프로젝트 이름을 설정합니다. |
| `gradlew`, `gradlew.bat`, `gradle-wrapper.jar`, `gradle-wrapper.properties` | 각각 Unix·Windows 실행 스크립트, 래퍼 실행 코드, Gradle 버전 설정입니다. |
| `AinoteProjectApplicationTests.java` | Spring 애플리케이션 컨텍스트를 띄우는 기본 테스트입니다. |

### 요청 처리와 서비스

| 파일 | 역할 |
|---|---|
| `MemberController.java`, `MemberService.java`, `MemberServiceImpl.java` | 회원 가입·인증 관련 요청을 받고 회원 로직을 정의·구현합니다. |
| `NoteController.java`, `NoteService.java`, `NoteServiceImpl.java` | 개인 노트와 하위 페이지, 휴지통, 카테고리 API를 제공하고 두 자료의 블록 이동을 한 트랜잭션으로 처리합니다. |
| `PostCommentService.java`, `PostCommentServiceImpl.java` | 게시글 댓글 조회·등록·수정·삭제 로직을 정의하고 처리합니다. |
| `PostController.java`, `PostService.java`, `PostServiceImpl.java` | 공용 게시글·공개 이미지·댓글 API와 공유 블록 저장 및 작성자 권한 확인을 처리합니다. |
| `SearchHistoryController.java`, `SearchHistoryService.java`, `SearchHistoryServiceImpl.java` | 회원별 검색 기록 API와 검색어 검증·저장·삭제 로직을 담당합니다. |
| `SettingsController.java`, `SettingsService.java`, `SettingsServiceImpl.java` | 환경설정 API와 회원별 설정 조회·저장 로직을 담당합니다. |
| `ChatController.java`, `ChatService.java`, `ChatServiceImpl.java` | 대화방과 메시지 이력을 조회·관리합니다. AI 메시지 전송은 준비 중입니다. |
| `NoteBlockValidator.java` | 노트 블록 검증을 위한 인터페이스입니다. |
| `AiKeyController.java`, `AiKeyService.java` | 회원별 Gemini·Groq API 키의 등록, 암호화 저장, 상태 확인 및 삭제를 처리합니다. |
| `AiService.java`, `AiServiceImpl.java` | 노트 요약, 페이지 초안과 이미지 생성, 포스트잇 정리 요청을 처리합니다. |
| `ImageStorageService.java`, `ImageStorageServiceImpl.java` | 노트 이미지 저장·조회, 다른 자료와 게시글에 사진 복사, 롤백이나 게시글 삭제 시 복사본 정리를 담당합니다. |
| `RecordCleanupJob.java` | 매일 한국 시간 오전 3시에 마지막 활동 후 30일이 지난 AI 노트 프롬프트 기록을 삭제합니다. |

### DTO

| 파일 | 담는 정보 |
|---|---|
| `UserDto.java`, `RegisterRequestDto.java` | 각각 회원 데이터와 회원가입 입력값입니다. |
| `NoteDto.java`, `NoteCreateRequestDto.java`, `NoteBlockDto.java` | 각각 노트 데이터, 새 노트 입력값, 본문 블록 데이터입니다. |
| `NoteCategoryDto.java` | 카테고리 번호, 소유자, 이름과 생성 시각을 담습니다. |
| `PostCommentDto.java` | 댓글 본문, 작성자 닉네임, 작성 시각을 담습니다. |
| `PostDto.java`, `SearchHistoryDto.java`, `UserSettingsDto.java` | 각각 게시글, 검색 기록, 회원별 환경설정 데이터입니다. |
| `ChatRoomDto.java`, `ChatMessageDto.java` | 각각 AI 대화방과 개별 메시지 데이터입니다. |
| `ChatRequestDto.java`, `ChatResponseDto.java` | 각각 AI 대화 요청과 응답에 사용하는 데이터입니다. |
| `AiKeyRequestDto.java`, `AiKeyStatusDto.java`, `ImageGenerateRequestDto.java` | API 키 등록과 상태 확인, 이미지 생성에 필요한 설명·스타일·비율을 전달합니다. |

### MyBatis 매퍼

Java 인터페이스는 매퍼 메서드를 선언하고 [매퍼 XML](backend/src/main/resources/mapper)은 실행할 SQL을 정의합니다.

| 매퍼 파일 | 담당 데이터 |
|---|---|
| `UserMapper.java`, `UserMapper.xml` | 회원 등록과 로그인 아이디 조회 |
| `NoteMapper.java`, `NoteMapper.xml` | 노트·하위 페이지·휴지통·즐겨찾기·카테고리 분류와 블록 이동용 행 잠금 조회 |
| `NoteCategoryMapper.java`, `NoteCategoryMapper.xml` | 회원별 카테고리 목록, 추가, 이름 변경, 삭제 |
| `PostCommentMapper.java`, `PostCommentMapper.xml` | 댓글 목록과 작성자 닉네임 조회 및 댓글 등록·수정·삭제 |
| `PostMapper.java`, `PostMapper.xml` | 공용 게시글 조회·등록·수정·삭제와 공유 블록 JSON 저장 |
| `SearchHistoryMapper.java`, `SearchHistoryMapper.xml` | 회원별 검색 기록과 기간이 지난 검색 기록 삭제 SQL |
| `UserSettingsMapper.java`, `UserSettingsMapper.xml` | 회원별 환경설정 조회와 저장 |
| `ChatRoomMapper.java`, `ChatRoomMapper.xml` | AI 대화방 조회·등록·갱신·삭제 |
| `ChatMessageMapper.java`, `ChatMessageMapper.xml` | 대화방별 메시지 조회와 등록 |
| `UserAiKeyMapper.java`, `UserAiKeyMapper.xml` | 회원별 AI 키 연동을 위한 매퍼 파일 |

각 프로젝트의 `.gitignore`는 Git에서 제외할 파일을 지정합니다. 백엔드의 `.gitattributes`는 Gradle 실행 파일 등의 줄 끝 처리 규칙을 지정합니다.

### 게시글 블록 저장 스키마

`backend/db/schema.sql`에는 게시글의 블록 배열을 저장하는 `posts.content_blocks` 컬럼이 포함되어 있습니다. 기존 DB에 이 컬럼이 없다면 아래 SQL을 한 번 실행합니다.

```sql
ALTER TABLE posts ADD COLUMN content_blocks JSON NULL;
```

### 댓글과 즐겨찾기 테이블

`backend/db/schema.sql`에 게시글 댓글용 `post_comments`와 회원별 노트 즐겨찾기용 `note_favorites`가 있습니다. 기존 DB에는 필요한 테이블의 `CREATE TABLE IF NOT EXISTS` 문만 실행합니다.

### 노트 카테고리 스키마

새 DB에는 `backend/db/schema.sql`의 카테고리 정의가 포함되어 있습니다. 기존 DB에서 카테고리 기능을 처음 적용할 경우, 해당 파일의 `CREATE TABLE note_categories` 문을 실행한 뒤 아래 내용을 한 번 적용합니다.

```sql
ALTER TABLE notes
  ADD COLUMN category_id BIGINT NULL,
  ADD INDEX idx_notes_category (category_id),
  ADD CONSTRAINT fk_notes_category
    FOREIGN KEY (category_id) REFERENCES note_categories (id) ON DELETE SET NULL;
```

## AI 노트 프롬프트 기록

기존 DB에서 `chat_rooms.source` 컬럼이 없다면 아래 SQL을 한 번 실행합니다. 새 DB에는 전체 스키마에 포함되어 있습니다.

```sql
ALTER TABLE chat_rooms ADD COLUMN source VARCHAR(30) DEFAULT NULL COMMENT '대화방을 만든 기능';
```

## Gemini와 Groq 설정

- 기존 DB의 사용량 테이블은 아래의 [통합 사용량 이관](#통합-사용량-이관) 절차로 갱신합니다.
- 기존 DB에서 Groq를 처음 추가할 때는 [Groq 마이그레이션](backend/db/add_groq_ai_key_provider.sql)을 한 번 실행합니다. 새 DB는 전체 스키마에 포함되어 있습니다.
- **환경설정 → AI 노트**에서 사용할 서비스의 API 키를 등록합니다. 등록한 키는 서버의 기존 암호화 설정으로 저장됩니다.
- **AI 사용량 → 요약 토큰 비교**에서 예시 길이와 Gemini 또는 Groq를 고른 뒤 **실측 시작**을 누릅니다. 서버가 로그인한 회원의 키로 같은 [예문](backend/src/main/resources/ai/summary-example.json)에 [프롬프트 규칙](backend/src/main/resources/ai/spec.md) 전체와 요약 규칙만 각각 적용합니다. 개인 노트는 전송하지 않습니다. 한 번의 비교에 API를 최대 2회 호출하며 요금이 발생할 수 있습니다.
- 기본 예시는 `o200k_base`로 미리 계산한 값입니다. 실측 탭의 감소율은 제공사가 보고한 입력 토큰 차이를 전체 규칙의 입력 토큰 수로 나눠 계산합니다. 실제 요금과 답변 품질은 출력 길이와 모델에 따라 달라질 수 있습니다.
- AI 노트의 텍스트 질문과 요약에서는 Gemini 또는 Groq를 선택할 수 있습니다. 페이지 초안, 노트 편집 제안, 퀴즈는 Gemini를 사용합니다.
- **AI 노트 → 이미지**에서 설명과 스타일, 화면 비율을 선택해 Gemini로 한 장을 생성합니다. 생성과 재생성은 유료이며 노트 본문은 전송하지 않습니다. 미리보기에서 **본문 끝에 넣기**를 누르면 추가 생성 없이 이미지 블록으로 삽입합니다.
- 포스트잇의 **Gemini와 Groq 함께 사용**을 켜면 Gemini가 캡처의 내용을 읽고 Groq가 메모와 함께 정리합니다. 사진 아래에 해당 설명이 붙은 상태로 미리보거나 저장할 수 있습니다. 텍스트만 있으면 Groq로 정리할 수 있습니다.

## 외부 자료와 파일 첨부

- **AI 노트 → 외부 자료와 파일**에서 공개 HTTPS 주소의 본문이나 텍스트 파일을 불러올 수 있습니다. AI 요청에는 화면에서 확인한 발췌문만 포함됩니다.
- 외부 웹페이지는 브라우저 교차 출처 접근을 허용해야 합니다. 직접 가져올 수 없는 경우 원본을 열어 내려받은 뒤 파일을 선택할 수 있습니다.
- 자료 제목 옆의 **파일 첨부** 버튼이나 본문 드래그 앤 드롭으로 최대 10MB의 파일을 첨부합니다. 파일 블록으로 다운로드할 수 있으며, 서버에서는 계정별로 저장합니다.

## 파일 첨부와 위젯 코드

| 파일 | 역할 |
| --- | --- |
| `NoteFileController.java` | 계정별 첨부파일 업로드와 다운로드 |
| `WidgetMemoSyncController.java`, `WidgetMemoSyncService.java` | 서버 메모 저장·조회와 버전 확인 |
| `WidgetAccountLinkService.java` | 웹 로그인 계정과 위젯을 연결하는 일회용 코드 |
| `AiKeyCipher.java` | 회원별 AI 키 암호화 |
| `AiUsageRecorder.java`, `AiUsageService.java`, `AiUsageReport.java` | Gemini·Groq 기록과 장애 복구, 회원별 기간·기능 통계 |
| `widget/main.cjs`, `preload.cjs` | Electron 창·트레이 관리와 렌더러에 노출하는 API |
| `widget/memo-bridge.cjs`, `memo-snapshot.cjs` | 로컬 요청 처리, 메모 백업과 복원 |
| `widget/index.html`, `renderer.js`, `memo-theme.css` | 메모 화면, 편집 동작, 테마 |
| `widget/drag-preview.html`, `tray-icon.png` | 드래그 미리보기와 트레이 아이콘 |
