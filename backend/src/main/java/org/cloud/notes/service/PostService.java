package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.PostDto;
import org.cloud.notes.dto.PostSummaryDto;

// 게시판 목록은 페이지 단위로 조회하고 상세 본문은 글을 열 때 가져온다.
public interface PostService {

    PostPage selectPosts(int page, String room, String field, String keyword);

    record PostPage(List<PostSummaryDto> items, int page, int totalPages) {}

    PostDto selectPostById(Long id);

    Long createPost(Long userId, String title, String content, String contentBlocks, String category, String roomId);

    boolean updatePost(Long id, Long userId, String title, String content, String contentBlocks, String category);

    boolean deletePost(Long id, Long userId);
}
