package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostDto;

public interface PostService {

    List<PostDto> selectPosts();

    PostDto selectPostById(Long id);

    Long createPost(Long userId, String title, String content, String contentBlocks, String category, String roomId);

    boolean updatePost(Long id, Long userId, String title, String content, String contentBlocks, String category);

    boolean deletePost(Long id, Long userId);
}
