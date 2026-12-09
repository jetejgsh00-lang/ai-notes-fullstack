package org.cloud.notes.mapper;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.WidgetMemoSnapshotDto;

public interface WidgetMemoSyncMapper {

    // 해당 회원의 메모와 서버 버전을 조회한다.
    WidgetMemoSnapshotDto selectByUserId(@Param("userId") Long userId);

    // 처음 동기화하는 회원의 메모를 저장한다.
    int insertSnapshot(
            @Param("userId") Long userId,
            @Param("snapshot") byte[] snapshot);

    // 저장 요청의 버전이 서버와 일치할 때만 메모를 갱신한다.
    int updateSnapshot(
            @Param("userId") Long userId,
            @Param("expectedVersion") long expectedVersion,
            @Param("snapshot") byte[] snapshot);
}