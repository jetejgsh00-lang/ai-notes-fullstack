package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostCommentDto;
import org.cloud.notes.mapper.PostCommentMapper;
import org.cloud.notes.mapper.PostMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
// 게시글 댓글을 조회하고 작성자 기준으로 수정·삭제한다.
public class PostCommentServiceImpl implements PostCommentService{
	private final PostCommentMapper postCommentMapper;
	private final PostMapper postMapper;

	@Override
	public List<PostCommentDto> listComments(Long postId) {
		return postCommentMapper.selectCommentsByPostId(postId);
	}

	@Override
	// 답글은 부모 댓글 번호를 함께 저장해 게시글 안에서 연결한다.
	public Long createComment(Long postId, Long userId, String content, Long parentCommentId) {
		if (postMapper.selectPostById(postId) == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "게시글을 찾을수 없습니다.");
		}

		PostCommentDto comment = new PostCommentDto();
		comment.setPostId(postId);
		comment.setUserId(userId);
		comment.setContent(content);
		comment.setParentCommentId(parentCommentId);
		// 같은 게시글 안에서 원댓글로 이어지는 경우에만 답글을 저장한다.
		if (postCommentMapper.insertComment(comment) == 0) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "답글을 달 댓글을 찾을 수 없습니다.");
		}

		return comment.getId();
	}

	@Override
	public boolean updateComment(Long postId, Long id, Long userId, String content) {
		PostCommentDto comment = new PostCommentDto();
		comment.setPostId(postId);
		comment.setId(id);
		comment.setUserId(userId);
		comment.setContent(content);

		return postCommentMapper.updateComment(comment) > 0;
	}

	@Override
	public boolean deleteComment(Long postId, Long id, Long userId) {
		return postCommentMapper.deleteComment(postId, id, userId) > 0;
	}

}
