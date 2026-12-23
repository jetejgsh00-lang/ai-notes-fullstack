package org.cloud.notes.service;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import org.cloud.notes.config.AiConfig;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
@RequiredArgsConstructor
public class GeminiUsageService {
    private static final ZoneId PACIFIC = ZoneId.of("America/Los_Angeles");
    private final JdbcTemplate jdbc;
    // 사용량 기록과 조회에 실제 호출과 같은 모델명을 쓴다.
    private final AiConfig.Gemini gemini;

    public void record(Long userId, Integer inputTokens) {
        try {
            jdbc.update("INSERT INTO gemini_usage_events (user_id, model, input_tokens, recorded_at_ms) VALUES (?, ?, ?, ?)",
                    userId, gemini.textModel(), inputTokens, System.currentTimeMillis());
        } catch (DataAccessException e) {
            // 사용량 기록 오류가 성공한 AI 답변을 버리게 하지 않는다.
            log.warn("Gemini usage recording failed ({})", e.getClass().getSimpleName());
        }
    }

    public List<ModelUsage> read(Long userId) {
        String currentModel = gemini.textModel();
        Instant now = Instant.now();
        var day = now.atZone(PACIFIC).toLocalDate();
        long dayStart = day.atStartOfDay(PACIFIC).toInstant().toEpochMilli();
        long minuteStart = now.minusSeconds(60).toEpochMilli();
        long resetAt = day.plusDays(1).atStartOfDay(PACIFIC).toInstant().toEpochMilli();

        // 자정 직전의 토큰도 최근 60초에 속하면 분당 집계에 포함한다.
        var rows = new java.util.ArrayList<>(jdbc.query("""
                SELECT model,
                       SUM(CASE WHEN recorded_at_ms >= ? THEN 1 ELSE 0 END) AS requests,
                       SUM(CASE WHEN recorded_at_ms > ? THEN COALESCE(input_tokens, 0) ELSE 0 END) AS input_tokens
                FROM gemini_usage_events
                WHERE user_id = ? AND recorded_at_ms >= ?
                GROUP BY model
                ORDER BY model
                """, (rs, row) -> new ModelUsage(rs.getString("model"), rs.getLong("requests"),
                        rs.getLong("input_tokens"), resetAt),
                dayStart, minuteStart, userId, Math.min(dayStart, minuteStart)));
        // 아직 호출한 적이 없는 모델도 사용량 화면에 표시한다.
        if (rows.stream().noneMatch(row -> row.model().equals(currentModel))) {
            rows.add(new ModelUsage(currentModel, 0, 0, resetAt));
        }
        return rows;
    }

    public record ModelUsage(String model, long requests, long inputTokens, long resetAt) {}
}
