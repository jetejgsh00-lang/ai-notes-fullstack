package org.cloud.notes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
//값 검증

public record ChatRequestDto (
//@Positive 값이들어오면 0보다 큰지 검사
	@Positive Long chatRoomId,//대화방번호
	@Positive Long noteId,//연결할 노트번호
	@NotBlank String message//질문
){}//추가동작추가
