package org.cloud.notes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record NoteCreateRequestDto(//노트를 새로 저장 할때마다 리액트에서 받는값
        @NotBlank @Size(max = 200) String title,
        @NotNull String content,
        @Positive Long parentNoteId
) {}
