import java.sql.DriverManager;
import org.flywaydb.core.Flyway;

// 앱 계정은 SELECT/INSERT/UPDATE/DELETE만 가진다. 마이그레이션 자격 증명은 별도로 받는다.
class MigrateUsage {
    public static void main(String[] args) throws Exception {
        boolean test = args.length == 1 && "--check".equals(args[0]);
        String url = test ? "jdbc:h2:mem:migration;MODE=MySQL;DB_CLOSE_DELAY=-1"
                : System.getenv().getOrDefault("DB_JDBC_URL", "jdbc:mysql://localhost:3306/ai_notes_db");
        String user = test ? "sa" : System.getenv("AI_NOTES_MIGRATION_USER");
        String password = test ? "" : System.getenv("AI_NOTES_MIGRATION_PASSWORD");
        if (!test && (user == null || user.isBlank() || password == null || password.isBlank()
                || !url.startsWith("jdbc:mysql:"))) {
            throw new IllegalArgumentException("AI_NOTES_MIGRATION_USER, AI_NOTES_MIGRATION_PASSWORD와 DB_JDBC_URL을 확인하세요.");
        }

        try (var connection = DriverManager.getConnection(url, user, password);
             var sql = connection.createStatement()) {
            if (test) {
                sql.execute("CREATE TABLE users(id BIGINT PRIMARY KEY)");
                sql.execute("INSERT INTO users VALUES(1)");
                sql.execute("RUNSCRIPT FROM 'db/add_gemini_usage_events.sql'");
                sql.execute("INSERT INTO gemini_usage_events(user_id,model,input_tokens,recorded_at_ms) VALUES(1,'demo',9,100)");
            }
            // 다른 DB에 잘못 적용하거나 빈 DB를 임의로 초기화하지 않는다.
            sql.executeQuery("SELECT id FROM users WHERE 1=0").close();
            var flyway = Flyway.configure().dataSource(url, user, password)
                    .locations("filesystem:db/migration").table("ai_notes_schema_history")
                    .baselineOnMigrate(true).baselineVersion("0").cleanDisabled(true).load();
            flyway.migrate();
            if (test) {
                flyway.migrate();
                try (var rs = sql.executeQuery("SELECT * FROM ai_usage_events")) {
                    if (!rs.next() || rs.getInt("input_tokens") != 9 || rs.getObject("total_tokens") != null
                            || !"Gemini".equals(rs.getString("provider")) || rs.next()) {
                        throw new IllegalStateException("기존 기록 이관 또는 재실행 검증 실패");
                    }
                }
                System.out.println("기존 사용량 보존 및 중복 방지 확인 완료");
            }
        }
    }
}
