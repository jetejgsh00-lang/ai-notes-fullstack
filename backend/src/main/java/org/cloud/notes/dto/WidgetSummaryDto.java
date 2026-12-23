package org.cloud.notes.dto;

import java.util.List;

// 포스트잇 정리 결과와 공급자별 사용량을 웹으로 전달한다.
// 각 캡처의 설명은 원본 첨부 번호로 구분한다.
public record WidgetSummaryDto(
		String summary,
		List<CaptureDescription> captures,
		List<TokenUsage> usage
) {
	public WidgetSummaryDto(String summary, List<CaptureDescription> captures) {
		this(summary, captures, List.of());
	}

	// 공급자가 반환한 사용량과 설정한 요청당 출력 한도다.
	public record TokenUsage(
			String provider,
			Integer inputTokens,
			Integer outputTokens,
			Integer outputLimit,
			Integer imageInputTokens,
			GroqRateLimit rateLimit) {

		public TokenUsage(String provider, Integer inputTokens, Integer outputTokens,
				Integer outputLimit, Integer imageInputTokens
				) {
			this(provider, inputTokens, outputTokens, outputLimit, imageInputTokens, null);

		}
	}
	//Groq 응답 헤더에서 받은 분당 토큰 한도
	public record GroqRateLimit(
			Long tokenLimit,
			Long remainingTokens,
			String resetAfter
			) {}

	public record CaptureDescription(
            int captureIndex,
            String description
    ) {}
}
