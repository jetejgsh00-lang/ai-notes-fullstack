package org.cloud.notes.service;

import java.util.UUID;

import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

public interface ImageStorageService {

    String save(Long userId, Long noteId, MultipartFile image);

    Resource load(Long userId, Long noteId, UUID imageId);

    String copyToNote(Long userId, Long sourceNoteId, UUID imageId, Long targetNoteId);

    String copyToPost(Long userId, Long noteId, UUID imageId, Long postId);
    //누구의 이미지를 붙일지와 어디에 할지
    Resource loadPostImage(Long postId, UUID imageId);// 복사본 파일을 찾음

    void deletePostImages(Long postId);
}
