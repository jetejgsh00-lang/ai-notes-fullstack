package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostDto;
import org.cloud.notes.mapper.PostMapper;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PostServiceImpl implements PostService {

    private final PostMapper postMapper;

    @Override
    public List<PostDto> selectPosts() {
        return postMapper.selectPosts();
    }

    @Override
    public PostDto selectPostById(Long id) {
        return postMapper.selectPostById(id);
    }

    @Override
    public Long createPost(Long userId, String title, String content) {
        PostDto post = new PostDto();
        post.setUserId(userId);
        post.setTitle(title);
        post.setContent(content);
        postMapper.insertPost(post);
        return post.getId();
    }

    @Override
    public boolean updatePost(Long id, Long userId, String title, String content) {
        PostDto post = new PostDto();
        post.setId(id);
        post.setUserId(userId);
        post.setTitle(title);
        post.setContent(content);
        return postMapper.updatePost(post) > 0;
    }

    @Override
    public boolean deletePost(Long id, Long userId) {
        return postMapper.deletePostById(id, userId) > 0;
    }
}
