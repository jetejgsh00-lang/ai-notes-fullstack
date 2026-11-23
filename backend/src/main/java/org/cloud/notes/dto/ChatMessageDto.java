package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ChatMessageDto {

	private Long id;
    private Long chatRoomId;
    private String role;
    private String content;
    private LocalDateTime createdAt;
}
