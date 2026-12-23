package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 게시글 상세 화면에 필요한 본문과 공유 블록을 함께 담는다.
@Getter
@Setter
public class PostDto {

        private Long id;
        private Long userId;
        private String authorNickname;
        private String title;
        private String category;
        private String roomId;
        private String content;
        private LocalDateTime createdAt;
        private LocalDateTime updatedAt;
        private String contentBlocks;
}
