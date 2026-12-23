package org.cloud.notes.service;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URLConnection;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.DosFileAttributeView;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;


@Service
// 노트 원본 이미지와 게시글용 복사본을 파일로 관리한다.
public class ImageStorageServiceImpl implements ImageStorageService {

    private static final Set<String> IMAGE_TYPES = Set.of("image/jpeg", "image/png", "image/gif");

    private final Path uploadDirectory;

    public ImageStorageServiceImpl(@Value("${app.note-images.directory:.data/note-images}") String uploadDirectory) {
        this.uploadDirectory = Path.of(uploadDirectory).toAbsolutePath().normalize();
    }

    @Override
    public String save(Long userId, Long noteId, MultipartFile image) {
        if (image.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "빈 이미지 파일입니다.");
        }

        UUID imageId = UUID.randomUUID();

        try (var input = new BufferedInputStream(image.getInputStream())) {
            String imageType = URLConnection.guessContentTypeFromStream(input);
            if (imageType == null || !IMAGE_TYPES.contains(imageType)) {
                throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                        "JPEG, PNG, GIF 이미지를 선택해 주세요.");
            }

            removeImageOnRollback(userId, noteId, imageId);
            writeNoteImage(userId, noteId, imageId, input);
        } catch (IOException exception) {
            throw new UncheckedIOException("노트 이미지를 저장하지 못했습니다.", exception);
        }

        return "/api/notes/" + noteId + "/images/" + imageId;
    }

    // 노트 사이에서 이미지 블록을 옮기면 대상 노트에 이미지 파일을 복사한다.
    @Override
    public String copyToNote(Long userId, Long sourceNoteId, UUID imageId, Long targetNoteId) {
        Resource source = load(userId, sourceNoteId, imageId);
        UUID targetImageId = UUID.randomUUID();
        removeImageOnRollback(userId, targetNoteId, targetImageId);
        try (var input = source.getInputStream()) {
            writeNoteImage(userId, targetNoteId, targetImageId, input);
        } catch (IOException exception) {
            throw new UncheckedIOException("대상 자료에 이미지를 복사하지 못했습니다.", exception);
        }
        return "/api/notes/" + targetNoteId + "/images/" + targetImageId;
    }

    // 페이지 저장이 취소되면 함께 쓴 이미지 파일도 정리한다.
    private void removeImageOnRollback(Long userId, Long noteId, UUID imageId) {
        Path destination = uploadDirectory.resolve(userId.toString())
                .resolve(noteId.toString()).resolve(imageId.toString());
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status != STATUS_ROLLED_BACK) return;
                    try {
                        Files.deleteIfExists(destination);
                    } catch (IOException exception) {
                        throw new UncheckedIOException("롤백된 자료의 이미지 복사본을 삭제하지 못했습니다.", exception);
                    }
                }
            });
        }
    }

    private void writeNoteImage(Long userId, Long noteId, UUID imageId, InputStream input) throws IOException {
        Path directory = uploadDirectory.resolve(userId.toString()).resolve(noteId.toString());
        Files.createDirectories(directory);
        Path temporaryFile = Files.createTempFile(directory, "upload-", ".tmp");
        try {
            Files.copy(input, temporaryFile, StandardCopyOption.REPLACE_EXISTING);
            Files.move(temporaryFile, directory.resolve(imageId.toString()));
        } finally {
            Files.deleteIfExists(temporaryFile);
        }
    }

    @Override
    public Resource load(Long userId, Long noteId, UUID imageId) {
        Path imagePath = uploadDirectory
                .resolve(userId.toString())
                .resolve(noteId.toString())
                .resolve(imageId.toString());

        if (!Files.isRegularFile(imagePath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        return new FileSystemResource(imagePath);
    }

    @Override//load로 본문을 읽고 이미지를 복사
    public String copyToPost(Long userId, Long noteId, UUID imageId, Long postId) {
        Resource source = load(userId, noteId, imageId);
        UUID postImageId = UUID.randomUUID();

        Path directory = uploadDirectory.resolveSibling("post-images")
                .resolve(postId.toString());
        Path destination = directory.resolve(postImageId.toString());

        try (var input = source.getInputStream()) {
            Files.createDirectories(directory);
            Files.copy(input,destination);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "게시글용 이미지를 복사하지 못했습니다.", e);
        }
        return "/api/posts/" + postId + "/images/" + postImageId;
    }

    @Override
    public Resource loadPostImage(Long postId, UUID imageId) {
        Path imagePath = uploadDirectory.resolveSibling("post-images")
                .resolve(postId.toString())
                .resolve(imageId.toString());

        if (!Files.isRegularFile(imagePath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        return new FileSystemResource(imagePath);
    }

    @Override
    public void deletePostImages(Long postId) {
        Path directory = uploadDirectory.resolveSibling("post-images").resolve(postId.toString());

        if (!Files.isDirectory(directory)) {
            return;
        }

        try {
            // 게시글용 복사본을 지우고 파일 목록을 닫은 뒤 빈 폴더를 삭제한다.
            try (var files = Files.newDirectoryStream(directory)) {
                //directory는 .data/post-images/{게시글 번호} 폴더
                for (Path file : files) {
                    Files.deleteIfExists(file);//여기서 폴더안의 사진지움
                }
            }

            // Windows에서는 읽기 전용 속성이 남아 있으면 빈 폴더도 삭제가 막힐 수 있다.
            DosFileAttributeView attributes = Files.getFileAttributeView(directory, DosFileAttributeView.class);
            if (attributes != null && attributes.readAttributes().isReadOnly()) {
                attributes.setReadOnly(false);//읽기전용 속성해제
            }
            Files.deleteIfExists(directory); //폴더 삭제
        } catch (IOException e) {
            throw new UncheckedIOException("게시글 이미지를 정리하지못했습니다.", e);
        }

    }
}
