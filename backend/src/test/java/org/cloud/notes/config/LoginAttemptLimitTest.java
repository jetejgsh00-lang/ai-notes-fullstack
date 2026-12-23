package org.cloud.notes.config;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

// 로그인 실패 누적과 잠금 해제, CSRF 검사를 실제 보안 필터를 거쳐 확인한다.
@SpringJUnitWebConfig(classes = {SecurityConfig.class, LoginAttemptLimitTest.MvcConfig.class})
class LoginAttemptLimitTest {
    private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");
    private static final String PASSWORD = "test-password-123";
    private static final String LOGIN_URL = "/api/users/login";

    @Autowired WebApplicationContext context;
    @Autowired PasswordEncoder encoder;
    @Autowired Clock clock;
    @MockitoBean UserMapper userMapper;

    private MockMvc mvc;
    private String loginId;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        when(clock.instant()).thenReturn(START);
        loginId = "learner-" + UUID.randomUUID();
        var user = new UserDto();
        user.setLoginId(loginId);
        user.setPasswordHash(encoder.encode(PASSWORD));
        user.setRole("USER");
        when(userMapper.selectByLoginId(anyString())).thenAnswer(call ->
                loginId.equalsIgnoreCase(call.getArgument(0)) ? user : null);
    }

    @Test
    void locksAfterFiveFailuresAndExpiresExactlyAfterFifteenMinutes() throws Exception {
        for (int i = 0; i < 5; i++) {
            login(loginId, "wrong").andExpect(status().isUnauthorized());
        }

        // 잠금 중에는 올바른 비밀번호도 거절하고, 잠금 시간을 늘리지 않는다.
        when(clock.instant()).thenReturn(START.plusSeconds(899));
        login(loginId, PASSWORD).andExpect(status().isUnauthorized())
                .andExpect(content().string(""));
        when(clock.instant()).thenReturn(START.plus(Duration.ofMinutes(15)));
        login(loginId, PASSWORD).andExpect(status().isNoContent());
    }

    @Test
    void successClearsEarlierFailures() throws Exception {
        for (int i = 0; i < 4; i++) {
            login(loginId, "wrong").andExpect(status().isUnauthorized());
        }
        login(loginId, PASSWORD).andExpect(status().isNoContent());
        login(loginId, "wrong").andExpect(status().isUnauthorized());
        login(loginId, PASSWORD).andExpect(status().isNoContent());
    }

    @Test
    void equivalentIdsShareTheCounterAndUnknownIdsReturnTheSameResponse() throws Exception {
        for (int i = 0; i < 5; i++) {
            login(loginId.toUpperCase(java.util.Locale.ROOT), "wrong")
                    .andExpect(status().isUnauthorized());
        }
        login(loginId, PASSWORD).andExpect(status().isUnauthorized())
                .andExpect(content().string(""));
        String unknown = "unknown-" + UUID.randomUUID();
        for (int i = 0; i < 6; i++) {
            login(unknown, "wrong").andExpect(status().isUnauthorized())
                    .andExpect(content().string(""));
        }
    }

    @Test
    void csrfIsStillRequired() throws Exception {
        mvc.perform(post(LOGIN_URL).param("loginId", loginId).param("password", PASSWORD))
                .andExpect(status().isForbidden());
    }

    private ResultActions login(String id, String password) throws Exception {
        return mvc.perform(post(LOGIN_URL).with(csrf())
                .param("loginId", id).param("password", password));
    }

    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    static class MvcConfig {
        @Bean Clock clock() {
            return mock(Clock.class);
        }

        @Bean @Primary LoginAttemptLimiter testLimiter(Clock clock) {
            return new LoginAttemptLimiter(clock);
        }
    }
}
