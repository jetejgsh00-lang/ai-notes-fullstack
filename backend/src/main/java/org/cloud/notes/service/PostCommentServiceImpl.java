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
public class PostCommentServiceImpl implements PostCommentService{
	private final PostCommentMapper postCommentMapper;
	private final PostMapper postMapper;

	@Override
	public List<PostCommentDto> listComments(Long postId) {
		return postCommentMapper.selectCommentsByPostId(postId);
	}

	@Override
	public Long createComment(Long postId, Long userId, String content) {
		if (postMapper.selectPostById(postId) == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "게시글을 찾을수 없습니다.");
		}

		PostCommentDto comment = new PostCommentDto();
		comment.setPostId(postId);
		comment.setUserId(userId);
		comment.setContent(content);
		postCommentMapper.insertComment(comment);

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
