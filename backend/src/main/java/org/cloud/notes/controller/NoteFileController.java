package org.cloud.notes.controller;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.Principal;
import java.util.Map;
import java.util.UUID;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.NoteService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/notes")
public class NoteFileController {
    private static final long MAX_BYTES = 10 * 1024L * 1024L;
    private final Path storage;
    private final UserMapper userMapper;
    private final NoteService noteService;

    public NoteFileController(@Value("${app.note-files.directory:.data/note-files}") String directory,
            UserMapper userMapper, NoteService noteService) {
        this.storage = Path.of(directory).toAbsolutePath().normalize();
        this.userMapper = userMapper;
        this.noteService = noteService;
    }

    // 파일은 계정별 폴더에 저장해 같은 계정 안에서 블록을 옮겨도 다운로드할 수 있다.
    @PostMapping(path = "/{noteId}/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, String> upload(@PathVariable("noteId") Long noteId,
            @RequestParam("file") MultipartFile file, Principal principal) throws IOException {
        Long userId = currentUserId(principal);
        if (noteService.selectNoteById(noteId, userId) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "10MB 이하의 파일을 선택해 주세요.");
        }

        UUID fileId = UUID.randomUUID();
        String filename = cleanFilename(file.getOriginalFilename());
        Path directory = storage.resolve(userId.toString());
        Files.createDirectories(directory);
        Path data = directory.resolve(fileId.toString());
        Path label = directory.resolve(fileId + ".name");
        try {
            Files.writeString(label, filename);
            file.transferTo(data);
        } catch (IOException failure) {
            try {
                Files.deleteIfExists(data);
                Files.deleteIfExists(label);
            } catch (IOException cleanupError) {
                failure.addSuppressed(cleanupError);
            }
            throw failure;
        }
        return Map.of("fileId", fileId.toString(), "name", filename);
    }

    // 다른 계정의 파일에는 접근할 수 없고 브라우저에는 다운로드로만 전달한다.
    @GetMapping("/files/{fileId}")
    public ResponseEntity<Resource> download(@PathVariable("fileId") UUID fileId,
            Principal principal) throws IOException {
        Path directory = storage.resolve(currentUserId(principal).toString());
        Path data = directory.resolve(fileId.toString());
        Path label = directory.resolve(fileId + ".name");
        if (!Files.isRegularFile(data) || !Files.isRegularFile(label)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        String filename = Files.readString(label);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(filename, StandardCharsets.UTF_8).build().toString())
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .contentLength(Files.size(data))
                .body(new FileSystemResource(data));
    }

    private Long currentUserId(Principal principal) {
        UserDto user = principal == null ? null : userMapper.selectByLoginId(principal.getName());
        if (user == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return user.getId();
    }

    // 내려받을 때 사용할 파일명에서 경로와 제어 문자를 정리한다.
    private static String cleanFilename(String name) {
        if (name == null) return "첨부 파일";
        String filename = name.replace('\\', '/');
        filename = filename.substring(filename.lastIndexOf('/') + 1)
                .replaceAll("\\p{Cntrl}", "").strip();
        if (filename.isEmpty()) return "첨부 파일";
        return filename.substring(0, filename.offsetByCodePoints(0,
                Math.min(150, filename.codePointCount(0, filename.length()))));
    }
}
