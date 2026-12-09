package org.cloud.notes.controller;

import java.io.IOException;
import java.security.Principal;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.dto.WidgetMemoSnapshotDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.WidgetMemoSyncService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/widget-memos/snapshot")
public class WidgetMemoSyncController {

    private static final int MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;

    private final WidgetMemoSyncService syncService;
    private final UserMapper userMapper;

    // 저장된 메모 데이터와 버전을 현재 회원에게만 돌려준다.
    @GetMapping
    public ResponseEntity<byte[]> getSnapshot(Principal principal) {
        WidgetMemoSnapshotDto saved = syncService.findSnapshot(currentUserId(principal));
        if (saved == null) {
            return ResponseEntity.noContent()
                    .cacheControl(CacheControl.noStore())
                    .build();
        }

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .eTag("\"" + saved.getVersion() + "\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(saved.getSnapshot());
    }

    @PutMapping(consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public SaveResponse saveSnapshot(
            @RequestParam("expectedVersion") long expectedVersion,
            HttpServletRequest request,
            Principal principal) throws IOException {
        Long userId = currentUserId(principal);

        // 길이 헤더가 없어도 정해진 크기까지만 읽는다.
        if (request.getContentLengthLong() > MAX_SNAPSHOT_BYTES) {
            throw new ResponseStatusException(HttpStatus.valueOf(413));
        }

        byte[] snapshot = request.getInputStream().readNBytes(MAX_SNAPSHOT_BYTES + 1);
        if (snapshot.length > MAX_SNAPSHOT_BYTES) {
            throw new ResponseStatusException(HttpStatus.valueOf(413));
        }

        return new SaveResponse(syncService.saveSnapshot(userId, expectedVersion, snapshot));
    }

    private Long currentUserId(Principal principal) {
        UserDto user = principal == null ? null : userMapper.selectByLoginId(principal.getName());
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return user.getId();
    }

    public record SaveResponse(long version) {}
}
