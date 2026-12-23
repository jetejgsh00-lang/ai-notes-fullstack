package org.cloud.notes.config;

import java.time.Clock;
import java.util.Locale;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.InternalAuthenticationServiceException;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;

@Configuration
// 로그인 세션과 요청별 접근 권한을 설정한다.
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    // 로그인 아이디로 회원을 조회해 Spring Security가 사용할 인증 정보를 만든다.
    @Bean
    public UserDetailsService userDetailsService(UserMapper userMapper) {
        return loginId -> {
            UserDto user = userMapper.selectByLoginId(loginId);
            if (user == null) {
                throw new UsernameNotFoundException("회원을 찾을 수 없습니다.");
            }

            return User.withUsername(user.getLoginId())
                    .password(user.getPasswordHash())
                    .roles(user.getRole())
                    .build();
        };
    }

    @Bean
    public LoginAttemptLimiter loginAttemptLimiter() {
        return new LoginAttemptLimiter(Clock.systemUTC());
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, UserDetailsService users,
            PasswordEncoder encoder, LoginAttemptLimiter loginAttempts) throws Exception {
        DaoAuthenticationProvider provider = new DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        ProviderManager passwordAuthentication = new ProviderManager(provider);

        // 비밀번호 검사를 실행하기 전에 해당 계정의 로그인 실패 횟수를 확인한다.
        http.authenticationManager(authentication -> {
                String loginId = attemptKey(users, authentication.getName());
                return loginAttempts.authenticate(loginId,
                        () -> passwordAuthentication.authenticate(authentication));
            })
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.GET, "/api/users/csrf").permitAll()//로그인없이 접근가능규칙
                .requestMatchers(HttpMethod.GET, "/api/posts", "/api/posts/{id}").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/posts/{id}/images/{imageId}").permitAll()//이미지 조회공개
                .requestMatchers(HttpMethod.POST, "/api/users/join", "/api/users/login").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/posts/{postId}/comments").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/users/widget-link/redeem").permitAll()//코드만 확인하는경로(로그인)
                .anyRequest().authenticated())//위에서 요청한거 이외에는 로그인이 필요함

            .exceptionHandling(exceptions -> exceptions//로그인없이 보호된주소에 접근하면 401로 응답
                .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))

            .formLogin(login -> login //로그인
                .loginProcessingUrl("/api/users/login")
                .usernameParameter("loginId")
                .passwordParameter("password")
                .successHandler((request, response, authentication) ->
                    response.setStatus(HttpStatus.NO_CONTENT.value()))
                .failureHandler((request, response, exception) ->
                    response.setStatus(HttpStatus.UNAUTHORIZED.value())))

            .logout(logout -> logout //로그아웃 후 (JSESSIONID) 쿠키 삭제,응답 204
                .logoutUrl("/api/users/logout")
                .deleteCookies("JSESSIONID")
                .logoutSuccessHandler((request, response, authentication) ->
                    response.setStatus(HttpStatus.NO_CONTENT.value())));

        return http.build();//실제로 적용SecurityFilterChain(보안필터)만들어반환
    }

    private String attemptKey(UserDetailsService users, String submittedId) {
        try {
            // MySQL이 같은 계정으로 찾는 입력은 저장된 아이디 하나로 횟수를 센다.
            return users.loadUserByUsername(submittedId).getUsername();
        } catch (UsernameNotFoundException notFound) {
            return submittedId.toLowerCase(Locale.ROOT);
        } catch (RuntimeException failure) {
            throw new InternalAuthenticationServiceException("회원 정보를 조회하지 못했습니다.", failure);
        }
    }
}
