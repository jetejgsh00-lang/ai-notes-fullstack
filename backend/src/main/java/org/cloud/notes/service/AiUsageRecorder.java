package org.cloud.notes.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.SQLException;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.json.JsonMapper;

@Component
@Slf4j
public class AiUsageRecorder {
    private final JdbcTemplate jdbc;
    private final Path directory;
    private final JsonMapper json = JsonMapper.builder().build();

    public AiUsageRecorder(JdbcTemplate jdbc,
            @Value("${app.usage.retry-directory:.data/ai-usage-pending}") String directory) {
        this.jdbc = jdbc;
        this.directory = Path.of(directory);
    }

    // 재처리 시에도 같은 요청 ID와 시각을 쓴다. 사용자 입력, 응답 본문, 키는 기록하지 않는다.
    record Event(String key, long userId, String provider, String model, String feature,
                 Integer input, Integer output, Integer total, long time) {
        String fileName() { return userId + "-" + key + ".json"; }
    }

    void record(long userId, String provider, String model, String feature,
                Integer input, Integer output, Integer total, long time) {
        Event event = new Event(UUID.randomUUID().toString(), userId, provider, model, feature,
                input, output, total, time);
        try {
            insert(event);
        } catch (DataAccessException ex) {
            if (accountDeleted(ex)) return;
            // DB 장애가 성공한 AI 답변에 영향을 주지 않도록 로컬 디스크에서 재시도를 기다린다.
            try {
                Files.createDirectories(directory);
                Path temp = directory.resolve(event.key() + ".tmp");
                Files.write(temp, json.writeValueAsBytes(event));
                Files.move(temp, directory.resolve(event.fileName()), StandardCopyOption.ATOMIC_MOVE);
                log.warn("AI 사용량 저장 보류, 재처리 예정 ({})", ex.getClass().getSimpleName());
            } catch (IOException | RuntimeException diskError) {
                log.error("AI 사용량 대기 파일을 저장하지 못했습니다 ({})", diskError.getClass().getSimpleName());
            }
        }
    }

    private void insert(Event event) {
        try {
            jdbc.update("""
                    INSERT INTO ai_usage_events
                        (event_key, user_id, provider, model, feature, input_tokens, output_tokens, total_tokens, recorded_at_ms)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, event.key(), event.userId(), event.provider(), event.model(), event.feature(),
                    event.input(), event.output(), event.total(), event.time());
        } catch (DuplicateKeyException alreadySaved) {
            // 커밋 후 연결이 끊겼거나 대기 파일 삭제만 실패했을 때 중복으로 기록하지 않는다.
            if (!Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT COUNT(*) > 0 FROM ai_usage_events WHERE event_key=? AND user_id=?",
                    Boolean.class, event.key(), event.userId()))) throw alreadySaved;
        }
    }

    private static boolean accountDeleted(DataAccessException ex) {
        return ex.getMostSpecificCause() instanceof SQLException sql && sql.getErrorCode() == 1452;
    }

    long pending(long userId) {
        if (!Files.isDirectory(directory)) return 0;
        try (var files = Files.newDirectoryStream(directory, userId + "-*.json")) {
            long count = 0;
            for (var ignored : files) count++;
            return count;
        } catch (IOException e) {
            log.warn("AI 사용량 재처리 대기 건수를 읽지 못했습니다.");
            return 0;
        }
    }

    @Scheduled(fixedDelay = 30_000, initialDelay = 5_000)
    public void retry() {
        if (!Files.isDirectory(directory)) return;
        try (var files = Files.newDirectoryStream(directory, "*.json")) {
            int processed = 0;
            for (Path file : files) {
                if (processed >= 100) break;
                if (Files.isSymbolicLink(file)) continue;
                try {
                    Event event = json.readValue(Files.readAllBytes(file), Event.class);
                    if (!event.fileName().equals(file.getFileName().toString())) continue;
                    try {
                        insert(event);
                    } catch (DataAccessException ex) {
                        // 탈퇴한 계정의 대기 기록은 복원하지 않는다.
                        if (!accountDeleted(ex)) {
                            log.warn("AI 사용량 재처리 보류 ({})", ex.getClass().getSimpleName());
                            return;
                        }
                    }
                    Files.deleteIfExists(file);
                    processed++;
                } catch (IOException | RuntimeException e) {
                    log.warn("AI 사용량 대기 파일 처리 실패 ({})", e.getClass().getSimpleName());
                }
            }
        } catch (IOException e) {
            log.warn("AI 사용량 대기 폴더에 접근할 수 없습니다.");
        }
    }
}
