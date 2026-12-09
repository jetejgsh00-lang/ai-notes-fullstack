package org.cloud.notes.dto;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class WidgetMemoSnapshotDto {

    // 서버에 저장된 메모 버전이다.
    private Long version;

    // 메모 본문, 탭 정보, 캡처를 묶은 데이터다.
    private byte[] snapshot;
}