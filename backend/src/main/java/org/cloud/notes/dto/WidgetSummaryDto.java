package org.cloud.notes.dto;

import java.util.List;

//record는 데이터를 담아서 전달하려고 간단하게 하는거
//전체 요약과 원본 캡처 번호별 설명을 담는다.
public record WidgetSummaryDto(//버가 웹에 보낼 전체 요약과 사진별 설명 묶음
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
