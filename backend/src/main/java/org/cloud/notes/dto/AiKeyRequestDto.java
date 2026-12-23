package org.cloud.notes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

// 키를 등록하거나 교체할 때 입력 길이와 빈 값을 검사한다.
@Setter
@Getter
public class AiKeyRequestDto {

	@NotBlank
	@Size(max = 512)
	private String apiKey;
}
