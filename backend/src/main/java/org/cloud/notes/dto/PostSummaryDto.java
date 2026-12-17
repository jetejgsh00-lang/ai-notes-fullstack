package org.cloud.notes.dto;

import java.time.LocalDateTime;

// 목록 화면에 표시하는 정보만 반환한다.
public record PostSummaryDto(
        Long id,
        Long userId,
        String title,
        String category,
        String roomId,
        String authorNickname,
        LocalDateTime createdAt
) {}
