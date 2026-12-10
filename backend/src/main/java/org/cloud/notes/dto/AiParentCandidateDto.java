package org.cloud.notes.dto;

import java.time.LocalDateTime;
import java.util.List;

//사용자가 저장할 상위 페이지를 고를 때 보여줄 정보
public record AiParentCandidateDto(
		Long id,
		String title,
		List<String> path,
		LocalDateTime updatedAt
		) {}
