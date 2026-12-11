-- 기존 회원 키를 유지하면서 Groq를 등록 가능한 서비스로 추가한다.
ALTER TABLE user_ai_keys
    MODIFY COLUMN provider ENUM('gemini','openai','groq')
    COLLATE utf8mb4_unicode_ci NOT NULL;
