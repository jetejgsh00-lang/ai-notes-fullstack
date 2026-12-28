-- 기존 앱과 병행 배포할 수 있도록 이전 테이블과 기록은 유지한다.
-- Gemini 사용량은 회원과 모델별로 기록하고 요청 원문이나 키는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS gemini_usage_events (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    model VARCHAR(120) NOT NULL,
    input_tokens INT NULL,
    recorded_at_ms BIGINT NOT NULL,
    INDEX idx_gemini_usage_user_time (user_id, recorded_at_ms),
    CONSTRAINT fk_gemini_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 한 API 응답을 한 건으로 저장한다. 원문, 답변, API 키는 보관하지 않는다.
CREATE TABLE IF NOT EXISTS ai_usage_events (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    event_key VARCHAR(48) NOT NULL UNIQUE,
    user_id BIGINT NOT NULL,
    provider VARCHAR(16) NOT NULL,
    model VARCHAR(120) NOT NULL,
    feature VARCHAR(24) NOT NULL,
    input_tokens INT NULL,
    output_tokens INT NULL,
    total_tokens INT NULL,
    recorded_at_ms BIGINT NOT NULL,
    INDEX idx_ai_usage_user_time (user_id, recorded_at_ms),
    CONSTRAINT fk_ai_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 종전에는 기능·출력·합계를 저장하지 않았다. 모르는 수치는 NULL로 둔다.
INSERT INTO ai_usage_events
    (event_key, user_id, provider, model, feature, input_tokens, recorded_at_ms)
SELECT CONCAT('legacy-', old_event.id), old_event.user_id, 'Gemini',
       old_event.model, 'OTHER', old_event.input_tokens, old_event.recorded_at_ms
FROM gemini_usage_events old_event
WHERE NOT EXISTS (
    SELECT 1 FROM ai_usage_events a WHERE a.event_key = CONCAT('legacy-', old_event.id)
);
