package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class NoteDto {

    private Long id;
    private Long userId;
    private Long parentNoteId;
    private String title;
    private String content;
    private String aiContent;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime deletedAt;//휴지통
    private Long categoryId; // null이면 미분류
}