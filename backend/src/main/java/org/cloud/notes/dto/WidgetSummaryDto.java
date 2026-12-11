package org.cloud.notes.dto;

import java.util.List;

//record는 데이터를 담아서 전달하려고 간단하게 하는거
//전체 요약과 원본 캡처 번호별 설명을 담는다.
public record WidgetSummaryDto(//버가 웹에 보낼 전체 요약과 사진별 설명 묶음
		String summary,
		List<CaptureDescription> captures
) {
	public record CaptureDescription(
            int captureIndex,
            String description
    ) {}
}
