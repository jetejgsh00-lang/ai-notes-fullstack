package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class ChatRoomDto {

	private Long id;
    private Long userId;
    private Long noteId;
    private String title;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private String source;
}
