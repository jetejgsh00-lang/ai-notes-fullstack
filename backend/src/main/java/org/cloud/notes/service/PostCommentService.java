package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostCommentDto;

// 댓글과 답글을 등록하고 작성자의 수정·삭제 요청을 처리한다.
public interface PostCommentService {

	List<PostCommentDto> listComments(Long postId);

	Long createComment(Long postId, Long userId, String content, Long parentCommentId);

	boolean updateComment(Long postId, Long id, Long userId, String content);

	boolean deleteComment(Long postId, Long id, Long userId);
}
