package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 회원의 대화방에 연결된 노트와 대화가 시작된 경로를 기록한다.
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
