package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 부모 댓글 번호로 일반 댓글과 답글을 구분한다.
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
