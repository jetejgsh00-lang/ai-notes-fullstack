package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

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
