package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.PostCommentDto;

public interface PostCommentMapper {

	List<PostCommentDto> selectCommentsByPostId(@Param("postId")Long postId);

	int insertComment(PostCommentDto comment);

	int updateComment(PostCommentDto comment);

	int deleteComment(@Param("postId") Long postId,@Param("id") Long id,@Param("userId") Long userId);
}
