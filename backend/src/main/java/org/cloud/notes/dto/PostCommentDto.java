package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class PostCommentDto {

	private Long id;
	private Long postId;
	private Long parentCommentId;
	private Long userId;
	private String authorNickname;
	private String content;
	private LocalDateTime createdAt;
}
