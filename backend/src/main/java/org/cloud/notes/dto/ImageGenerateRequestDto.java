package org.cloud.notes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

// 이미지 한 장에 필요한 설명, 화풍, 가로세로 비율을 검증한다.
public record ImageGenerateRequestDto(
        @NotBlank @Size(max = 1000) String prompt,
        @Size(max = 60) String style,
        @NotBlank @Pattern(regexp = "1:1|16:9|9:16") String ratio
) {}