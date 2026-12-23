package org.cloud.notes.dto;

import lombok.Getter;
import lombok.Setter;

// DB에서 읽은 암호화된 키를 서버의 복호화 단계로 전달한다.
@Getter
@Setter
public class StoredAiKeyDto {

    private byte[] encryptedApiKey;
}
