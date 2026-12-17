-- MySQL 관리자가 최초 한 번 실행한다. 생성된 비밀번호는 로컬 실행 환경에만 보관한다.
CREATE USER 'ai_notes_app'@'localhost' IDENTIFIED BY RANDOM PASSWORD;

-- 앱은 ai_notes_db의 데이터만 읽고 쓴다. 스키마 변경은 관리자 계정으로 실행한다.
GRANT SELECT, INSERT, UPDATE, DELETE
ON `ai_notes_db`.*
TO 'ai_notes_app'@'localhost';

SHOW GRANTS FOR 'ai_notes_app'@'localhost';
