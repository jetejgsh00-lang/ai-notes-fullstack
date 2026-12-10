package org.cloud.notes.dto;

import java.util.List;

//ai가 제안한 페이지 제목, 본문, 상위 경로를 담음
public record AiPageDraftDto(
		String title,
		String content,
		List<String> parentPath
		) {}
