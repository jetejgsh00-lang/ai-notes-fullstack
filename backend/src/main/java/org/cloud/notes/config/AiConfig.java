package org.cloud.notes.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration(proxyBeanMethods = false)
public class AiConfig {

    // 각 클라이언트와 모델을 함께 주입하고 회원별 API 키는 요청할 때만 붙인다.
    public record Gemini(RestClient client, String textModel, String imageModel) {}
    public record Groq(RestClient client, String textModel) {}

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
        // Gemini 캡처 분석은 최대 8장까지 장당 256토큰으로 계산한다.
        public int geminiCaptureOutputTokens(int count) {
            return Math.min(count, 8) * 256;
        }
    }

    // 두 모델의 공통 입력 글자 수와 Groq 캡처 정리의 출력 토큰 수를 제한한다.
    @Bean
    public Limits aiLimits(
            @Value("${ai.gemini.max-text-request-characters:48000}") int maxTextRequestCharacters) {
        return new Limits(maxTextRequestCharacters, 3072);
    }
}
