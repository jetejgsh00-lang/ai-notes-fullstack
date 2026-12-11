package org.cloud.notes.dto;

import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// 사용자가 화면에서 확인한 범위를 서버가 그대로 적용한다.
public record AiContextScope(
        Mode mode,
        @Size(max = 128) String headingId,
        @Size(max = 4) List<@NotBlank @Size(max = 128) String> blockIds
) {
    public enum Mode { NOTE, SECTION, BLOCKS, SELECTION, SELECTION_CONTEXT, PREVIOUS, EXTERNAL }
}
