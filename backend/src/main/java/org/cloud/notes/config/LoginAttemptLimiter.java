package org.cloud.notes.config;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;

public class LoginAttemptLimiter {
    private static final int MAX_FAILURES = 5;
    private static final Duration RETENTION = Duration.ofMinutes(15);
    private static final int LOCK_COUNT = 64;

    private final Clock clock;
    private final ConcurrentHashMap<String, Attempt> attempts = new ConcurrentHashMap<>();
    private final Object[] locks = new Object[LOCK_COUNT];

    public LoginAttemptLimiter(Clock clock) {
        this.clock = clock;
        Arrays.setAll(locks, index -> new Object());
    }

    Authentication authenticate(String loginId, Supplier<Authentication> checkCredentials) {
        // 같은 아이디의 잠금 확인, 비밀번호 검사, 결과 기록을 순서대로 처리한다.
        synchronized (locks[Math.floorMod(loginId.hashCode(), locks.length)]) {
            Attempt attempt = attempts.get(loginId);
            if (attempt != null && !attempt.expiresAt().isAfter(clock.instant())) {
                attempts.remove(loginId, attempt);
                attempt = null;
            }
            int failures = attempt == null ? 0 : attempt.failures();
            if (failures >= MAX_FAILURES) {
                // 잠금 중에는 비밀번호 검사를 생략하고 기존 401 응답 경로를 사용한다.
                throw new BadCredentialsException("로그인에 실패했습니다.");
            }

            try {
                Authentication result = checkCredentials.get();
                attempts.remove(loginId);
                return result;
            } catch (BadCredentialsException failure) {
                attempts.put(loginId, new Attempt(failures + 1, clock.instant().plus(RETENTION)));
                throw failure;
            }
        }
    }

    @Scheduled(fixedDelay = 60_000)
    // 추가 로그인 시도가 없어도 만료된 기록은 메모리에서 정리한다.
    public void purgeExpiredAttempts() {
        Instant now = clock.instant();
        // 만료된 기록을 매분 정리한다. 로그인 시에도 만료를 즉시 확인한다.
        attempts.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(now));
    }

    private record Attempt(int failures, Instant expiresAt) {}
}
