package org.cloud.notes.service;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.cloud.notes.config.AiConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.web.server.ResponseStatusException;

class AiUsageReportTest {
    // 한국 월요일 0시 30초. 분당 사용량은 전날 마지막 30초를 포함한다.
    private static final Instant NOW = Instant.parse("2026-12-27T15:00:30Z");
    @TempDir Path dir;
    JdbcTemplate jdbc;
    AiUsageRecorder writer;
    AiUsageService service;

    @BeforeEach
    void setup() {
        var db = new DriverManagerDataSource("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        jdbc = new JdbcTemplate(db);
        jdbc.execute("CREATE TABLE users(id BIGINT PRIMARY KEY)");
        jdbc.execute("INSERT INTO users VALUES (7),(8)");
        new ResourceDatabasePopulator(new FileSystemResource("db/migration/V1__ai_usage_events.sql")).execute(db);
        writer = new AiUsageRecorder(jdbc, dir.toString());
        service = new AiUsageService(jdbc, new AiConfig.Gemini(null, "flash", "image"),
                new AiConfig.Groq(null, "chat"), writer, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    @Test
    void groupsByKoreanCalendarAndMemberWithoutEstimatingMissingCounts() {
        service.record(7L, "Gemini", "flash", "SUMMARY", 5, 3, 11);
        service.record(7L, "Gemini", "flash", "SUMMARY", 2, null, null);
        service.record(7L, "Groq", "chat", "CHAT", 20, 4, 24);
        service.record(8L, "Gemini", "flash", "SUMMARY", 99, 77, 176);
        writer.record(7L, "Groq", "chat", "CHAT", 4, 1, 5, NOW.minusSeconds(30).toEpochMilli()-1);
        writer.record(7L, "Gemini", "flash", "EDIT", 6, 1, 7, NOW.minusSeconds(60).toEpochMilli());
        var report = service.report(7L, "day");
        assertEquals(14, report.series().size());
        assertEquals(3, report.features().size());
        assertEquals(new AiUsageReport.PeriodRow("12/28", "Gemini", 2, 7L, null, null), report.series().get(12));
        assertEquals(new AiUsageReport.PeriodRow("12/27", "Groq", 1, 4L, 1L, 5L), report.series().get(11));
        assertEquals(new AiUsageReport.FeatureRow("CHAT", "Groq", 2, 24L, 5L, 29L),
                report.features().stream().filter(row -> row.feature().equals("CHAT")).findFirst().orElseThrow());
        assertEquals(3, report.models().getFirst().requests());
        assertEquals(7L, report.models().getFirst().inputTokens());
        assertEquals(1, report.models().getLast().requests());
        assertEquals(24L, report.models().getLast().inputTokens());
        assertEquals(Instant.parse("2026-12-28T08:00:00Z").toEpochMilli(), report.models().getFirst().resetAt());
        assertEquals(Instant.parse("2026-12-28T15:00:00Z").toEpochMilli(), report.models().getLast().resetAt());
        var week = service.report(7L, "week");
        assertEquals(16, week.series().size());
        assertEquals("12/21", week.series().get(12).label());
        assertEquals(1, week.series().get(12).requests());
        assertEquals("12/28", week.series().get(14).label());
        assertEquals(2, week.series().get(14).requests());
        var month = service.report(7L, "month");
        assertEquals(12, month.series().size());
        assertEquals("26.07", month.series().getFirst().label());
        assertEquals(3, month.series().get(10).requests());
        assertNull(month.series().get(10).totalTokens());
        assertEquals(400, assertThrows(ResponseStatusException.class, () -> service.report(7L, "year")).getStatusCode().value());
    }

    @Test
    void excludesEventsBeforeTheChartAndHandlesPacificSummerTime() {
        Instant summer = Instant.parse("2027-06-19T07:00:01Z");
        var next = new AiUsageService(jdbc, new AiConfig.Gemini(null,"flash","image"),
                new AiConfig.Groq(null,"chat"), writer, Clock.fixed(summer, ZoneOffset.UTC));
        service.record(7L, "Gemini", "flash", "SUMMARY", 5, 2, 7);
        writer.record(7L, "Gemini", "flash", "QUIZ", null, 1, null, summer.minusSeconds(2).toEpochMilli());
        var report = next.report(7L, "month");
        assertEquals(1, report.features().size());
        assertEquals(0, report.models().getFirst().requests());
        assertNull(report.models().getFirst().inputTokens());
        assertEquals(Instant.parse("2027-06-20T07:00:00Z").toEpochMilli(), report.models().getFirst().resetAt());
        assertEquals(List.of("Gemini"), next.read(7L).stream().map(AiUsageService.ModelUsage::provider).toList());
    }

    @Test
    void retriesAfterRestartWithOriginalTimeAndNoDoubleCounting() throws Exception {
        jdbc.execute("ALTER TABLE ai_usage_events RENAME TO offline_events");
        service.record(7L, "Groq", "chat", "WIDGET", 5, 3, 8);
        assertEquals(1, writer.pending(7));
        assertEquals(0, writer.pending(8));
        Path saved;
        try (var files = Files.list(dir)) { saved = files.findFirst().orElseThrow(); }
        byte[] copy = Files.readAllBytes(saved);
        jdbc.execute("ALTER TABLE offline_events RENAME TO ai_usage_events");
        var restarted = new AiUsageRecorder(jdbc, dir.toString());
        restarted.retry();
        assertEquals(0, restarted.pending(7));
        Files.write(saved, copy);
        restarted.retry();
        assertEquals(0, restarted.pending(7));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM ai_usage_events", Integer.class));
        assertEquals(NOW.toEpochMilli(), jdbc.queryForObject("SELECT recorded_at_ms FROM ai_usage_events", Long.class));
        assertEquals(8, service.report(7L, "day").series().getLast().totalTokens());
    }
}
