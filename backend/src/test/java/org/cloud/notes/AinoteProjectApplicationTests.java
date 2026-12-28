package org.cloud.notes;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.security.SecureRandom;
import java.util.Base64;
import org.cloud.notes.service.AiUsageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

// 실제 DB와 보류 중인 사용량 파일을 건드리지 않고 앱을 시작한다.
@SpringBootTest(properties = {
    "DB_USERNAME=sa", "spring.datasource.hikari.password=",
    "spring.datasource.hikari.driver-class-name=org.h2.Driver",
    "spring.datasource.hikari.jdbc-url=jdbc:h2:mem:ai_notes_test;MODE=MySQL",
    "app.usage.retry-directory=build/test-usage-pending"
})
class AinoteProjectApplicationTests {
    @DynamicPropertySource
    static void testKey(DynamicPropertyRegistry properties) {
        byte[] testKey = new byte[32];
        new SecureRandom().nextBytes(testKey);
        properties.add("AI_NOTES_KEY_ENCRYPTION_KEY", () -> Base64.getEncoder().encodeToString(testKey));
    }

    @Test
    void contextLoads(@Autowired JdbcTemplate jdbc, @Autowired AiUsageService usage) {
        jdbc.execute("CREATE TABLE users (id BIGINT PRIMARY KEY)");
        jdbc.execute("INSERT INTO users VALUES (7)");
        new ResourceDatabasePopulator(new FileSystemResource("db/migration/V1__ai_usage_events.sql"))
                .execute(jdbc.getDataSource());
        usage.record(7L, "Groq", "demo", "SUMMARY", 40, 20, 60);
        var report = usage.report(7L, "day");
        assertEquals(60L, report.features().getFirst().totalTokens());
        assertEquals(0L, report.pending());
    }
}
