package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.PostDto;

public interface PostMapper {

    List<PostDto> selectPosts();

    PostDto selectPostById(@Param("id") Long id);

    int insertPost(PostDto post);

    int updatePost(PostDto post);

    int deletePostById(@Param("id") Long id, @Param("userId") Long userId);
    //저장블록
    int updatePostContentBlocks(PostDto post);



}
