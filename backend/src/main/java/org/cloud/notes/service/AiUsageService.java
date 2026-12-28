package org.cloud.notes.service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.cloud.notes.config.AiConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AiUsageService {
    private static final ZoneId PACIFIC = ZoneId.of("America/Los_Angeles");
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private final JdbcTemplate jdbc;
    private final AiConfig.Gemini gemini;
    private final AiConfig.Groq groq;
    private final AiUsageRecorder recorder;
    private final Clock clock;

    @Autowired
    public AiUsageService(JdbcTemplate jdbc, AiConfig.Gemini gemini, AiConfig.Groq groq, AiUsageRecorder recorder) {
        this(jdbc, gemini, groq, recorder, Clock.systemUTC());
    }

    AiUsageService(JdbcTemplate jdbc, AiConfig.Gemini gemini, AiConfig.Groq groq,
                       AiUsageRecorder recorder, Clock clock) {
        this.jdbc = jdbc;
        this.gemini = gemini;
        this.groq = groq;
        this.recorder = recorder;
        this.clock = clock;
    }

    public void record(Long userId, String provider, String model, String feature,
                       Integer input, Integer output, Integer total) {
        recorder.record(userId, provider, model, feature, input, output, total, clock.millis());
    }

    public record ModelUsage(String provider, String model, long requests, Long inputTokens, long resetAt) {}

    // 기존 Gemini 전용 API는 계속 지원한다.
    public List<ModelUsage> read(Long userId) {
        return models(userId, clock.instant()).stream().filter(row -> row.provider.equals("Gemini")).toList();
    }

    @Transactional(readOnly = true)
    public AiUsageReport report(Long userId, String period) {
        Instant now = clock.instant();
        var report = new AiUsageReport.Buckets(period, LocalDate.ofInstant(now, SEOUL));
        // 한국 시간의 일자로 먼저 묶어 원본 요청을 자바 메모리에 전부 올리지 않는다.
        // UTC+9를 더하고 소수 자릿수를 확보해 MySQL에서 자정 직전 밀리초가 반올림되지 않게 한다.
        // 토큰 응답이 하나라도 빠진 항목은 합계를 NULL로 유지한다.
        jdbc.query("""
                SELECT FLOOR((recorded_at_ms + 32400000.00000000) / 86400000) AS kst_day, provider, feature,
                       COUNT(*) AS calls,
                       CASE WHEN COUNT(input_tokens)=COUNT(*) THEN SUM(input_tokens) END AS inputs,
                       CASE WHEN COUNT(output_tokens)=COUNT(*) THEN SUM(output_tokens) END AS outputs,
                       CASE WHEN COUNT(total_tokens)=COUNT(*) THEN SUM(total_tokens) END AS totals
                FROM ai_usage_events
                WHERE user_id=? AND recorded_at_ms BETWEEN ? AND ?
                GROUP BY kst_day, provider, feature
                """, rs -> {
                    report.add(LocalDate.ofEpochDay(rs.getLong("kst_day")), rs.getString("provider"),
                            rs.getString("feature"), rs.getLong("calls"), rs.getObject("inputs", Long.class),
                            rs.getObject("outputs", Long.class), rs.getObject("totals", Long.class));
                }, userId, midnight(report.start(), SEOUL), now.toEpochMilli());
        return report.finish(now.toEpochMilli(), recorder.pending(userId), models(userId, now));
    }

    private static long midnight(LocalDate day, ZoneId zone) {
        return day.atStartOfDay(zone).toInstant().toEpochMilli();
    }

    private List<ModelUsage> models(long userId, Instant now) {
        var pacificDay = LocalDate.ofInstant(now, PACIFIC);
        var koreanDay = LocalDate.ofInstant(now, SEOUL);
        long geminiStart = midnight(pacificDay, PACIFIC);
        long groqStart = midnight(koreanDay, SEOUL);
        long geminiReset = midnight(pacificDay.plusDays(1), PACIFIC);
        long groqReset = midnight(koreanDay.plusDays(1), SEOUL);
        long minute = now.minusSeconds(60).toEpochMilli();

        // Groq의 일일 기준은 사용자가 설정한 로컬 한도다. 자정 직전 60초도 포함한다.
        var rows = new ArrayList<>(jdbc.query("""
                SELECT provider, model,
                       SUM(CASE WHEN recorded_at_ms >= (CASE WHEN provider='Gemini' THEN ? ELSE ? END)
                           THEN 1 ELSE 0 END) AS requests,
                       CASE WHEN COUNT(CASE WHEN recorded_at_ms > ? AND input_tokens IS NULL THEN 1 END)=0
                           THEN SUM(CASE WHEN recorded_at_ms > ? THEN input_tokens ELSE 0 END) END AS inputs
                FROM ai_usage_events
                WHERE user_id=? AND recorded_at_ms BETWEEN ? AND ?
                GROUP BY provider, model
                ORDER BY provider, model
                """, (rs, index) -> new ModelUsage(rs.getString("provider"), rs.getString("model"),
                        rs.getLong("requests"), rs.getObject("inputs", Long.class),
                        "Gemini".equals(rs.getString("provider")) ? geminiReset : groqReset),
                geminiStart, groqStart, minute, minute, userId, Math.min(minute, Math.min(geminiStart, groqStart)),
                now.toEpochMilli()));
        addDefault(rows, "Gemini", gemini.textModel(), geminiReset);
        addDefault(rows, "Groq", groq.textModel(), groqReset);
        rows.sort(java.util.Comparator.comparing(ModelUsage::provider).thenComparing(ModelUsage::model));
        return rows;
    }

    private static void addDefault(List<ModelUsage> rows, String provider, String model, long reset) {
        if (rows.stream().noneMatch(row -> row.provider.equals(provider) && row.model.equals(model))) {
            rows.add(new ModelUsage(provider, model, 0, 0L, reset));
        }
    }
}
