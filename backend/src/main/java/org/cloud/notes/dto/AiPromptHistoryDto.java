package org.cloud.notes.dto;

import java.time.LocalDateTime;

// AI 노트에서 한 번의 요청으로 저장한 질문과 답변이다.
public record AiPromptHistoryDto(Long id, String prompt, String answer, LocalDateTime createdAt) {}
