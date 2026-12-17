package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.PostDto;
import org.cloud.notes.dto.PostSummaryDto;

public interface PostMapper {

    long countPosts(@Param("room") String room, @Param("field") String field,
            @Param("query") String query);

    List<PostSummaryDto> selectPosts(@Param("room") String room, @Param("field") String field,
            @Param("query") String query, @Param("limit") int limit, @Param("offset") long offset);

    PostDto selectPostById(@Param("id") Long id);

    int insertPost(PostDto post);

    int updatePost(PostDto post);

    int deletePostById(@Param("id") Long id, @Param("userId") Long userId);
    //저장블록
    int updatePostContentBlocks(PostDto post);



}
