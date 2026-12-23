package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 대화방에서 질문과 답변을 구분할 수 있도록 발화자 역할을 함께 담는다.
@Getter
@Setter
public class ChatMessageDto {

	private Long id;
    private Long chatRoomId;
    private String role;
    private String content;
    private LocalDateTime createdAt;
}
