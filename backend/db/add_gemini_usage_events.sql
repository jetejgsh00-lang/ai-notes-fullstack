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
