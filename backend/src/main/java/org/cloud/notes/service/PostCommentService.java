package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostCommentDto;

public interface PostCommentService {

	List<PostCommentDto> listComments(Long postId);

	Long createComment(Long postId, Long userId, String content, Long parentCommentId);

	boolean updateComment(Long postId, Long id, Long userId, String content);

	boolean deleteComment(Long postId, Long id, Long userId);
}
