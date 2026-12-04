package org.cloud.notes.dto;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StoredAiKeyDto {

    private byte[] encryptedApiKey;
}
