package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.PostCommentDto;

// 게시글별 댓글을 조회하고 수정과 삭제에는 작성자 번호를 사용한다.
public interface PostCommentMapper {

	List<PostCommentDto> selectCommentsByPostId(@Param("postId")Long postId);

	int insertComment(PostCommentDto comment);

	int updateComment(PostCommentDto comment);

	int deleteComment(@Param("postId") Long postId,@Param("id") Long id,@Param("userId") Long userId);
}
