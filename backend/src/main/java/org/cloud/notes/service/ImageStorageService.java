package org.cloud.notes.service;

import java.util.UUID;

import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

public interface ImageStorageService {

    String save(Long userId, Long noteId, MultipartFile image);

    Resource load(Long userId, Long noteId, UUID imageId);
}
