package org.cloud.notes.service;

import org.cloud.notes.dto.WidgetMemoSnapshotDto;
import org.cloud.notes.mapper.WidgetMemoSyncMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class WidgetMemoSyncService {

    private final WidgetMemoSyncMapper mapper;

    public WidgetMemoSnapshotDto findSnapshot(Long userId) {
        return mapper.selectByUserId(userId);
    }

    // 처음 백업할 때와 기존 백업을 갱신할 때의 버전 검사를 구분한다.
    public long saveSnapshot(Long userId, long expectedVersion, byte[] snapshot) {
        if (expectedVersion < 0 || expectedVersion == Long.MAX_VALUE
                || snapshot == null || snapshot.length == 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "메모 데이터나 버전이 올바르지 않아요.");
        }

        // 버전 0은 서버에 저장한 적이 없다는 뜻이다.
        if (expectedVersion == 0) {
            try {
                mapper.insertSnapshot(userId, snapshot);
                return 1;
            } catch (DuplicateKeyException exception) {
                throw versionConflict();
            }
        }

        // 서버 버전이 바뀌었으면 기존 데이터를 덮어쓰지 않는다.
        if (mapper.updateSnapshot(userId, expectedVersion, snapshot) == 0) {
            throw versionConflict();
        }

        return expectedVersion + 1;
    }

    private ResponseStatusException versionConflict() {
        return new ResponseStatusException(
                HttpStatus.CONFLICT, "다른 곳에서 메모를 먼저 저장했어요.");
    }
}