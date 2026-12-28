package org.cloud.notes.config;

import java.net.http.HttpClient;
import java.time.Duration;
import org.cloud.notes.dto.WidgetSummaryMode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration(proxyBeanMethods = false)
public class AiConfig {

    // 각 클라이언트와 모델을 함께 주입하고 회원별 API 키는 요청할 때만 붙인다.
    public record Gemini(RestClient client, String textModel, String imageModel) {}
    public record Groq(RestClient client, String textModel) {}
    public record BenchmarkClients(RestClient gemini, RestClient groq) {}

    // 실측은 두 요청을 순차 실행한다. 응답이 멈춰도 같은 회원의 다음 실측을 계속 막지 않는다.
    @Bean
    public BenchmarkClients benchmarkClients(Gemini gemini, Groq groq) {
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        var factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(55));
        return new BenchmarkClients(gemini.client().mutate().requestFactory(factory).build(),
                groq.client().mutate().requestFactory(factory).build());
    }

    // 일반 노트와 이미지 생성은 같은 API 주소에 서로 다른 모델을 사용한다.
    @Bean
    public Gemini gemini(
            @Value("${ai.gemini.text-model:gemini-3.5-flash-lite}") String textModel,
            @Value("${ai.gemini.image-model:gemini-3.1-flash-lite-image}") String imageModel) {
        RestClient client = RestClient.builder()
                .baseUrl("https://generativelanguage.googleapis.com")
                .build();
        return new Gemini(client, textModel, imageModel);
    }

    // Groq가 텍스트 답변과 포스트잇 정리에 사용할 모델을 지정한다.
    @Bean
    public Groq groq(@Value("${ai.groq.text-model:openai/gpt-oss-20b}") String textModel) {
        RestClient client = RestClient.builder()
                .baseUrl("https://api.groq.com")
                .build();
        return new Groq(client, textModel);
    }

    public record Limits(int maxTextRequestCharacters, int groqCaptureOutputTokens) {
        // 실제 사용량은 제공사가 알려 준 값이다. 이 숫자는 요청당 최대 출력량이다.
        public int widgetGeminiLimit(WidgetSummaryMode mode, int count) {
            if (count == 0) {
                return switch (mode) {
                    case ECONOMY -> 512;
                    case STANDARD -> 1024;
                    case DETAIL -> 2048;
                };
            }
            // 표준은 기존 장당 256토큰을 유지하고, 상한 계산은 최대 8장으로 제한한다.
            int perImage = switch (mode) {
                case ECONOMY -> 192;
                case STANDARD -> 256;
                case DETAIL -> 512;
            };
            return Math.min(count, 8) * perImage;
        }

        // Groq는 메모 정리 분량에 캡처별 설명 분량을 더하되 서버 전체 상한을 넘기지 않는다.
        public int widgetGroqLimit(WidgetSummaryMode mode, int count) {
            int images = Math.min(count, 8);
            int limit = switch (mode) {
                case ECONOMY -> 768 + 128 * images;
                case STANDARD -> 1024 + 192 * images;
                case DETAIL -> 2048 + 384 * images;
            };
            return Math.min(groqCaptureOutputTokens, limit);
        }
    }

    // 두 모델의 공통 입력 글자 수와 Groq 캡처 정리의 출력 토큰 수를 제한한다.
    @Bean
    public Limits aiLimits(
            @Value("${ai.gemini.max-text-request-characters:48000}") int maxTextRequestCharacters) {
        return new Limits(maxTextRequestCharacters, 3072);
    }
}
