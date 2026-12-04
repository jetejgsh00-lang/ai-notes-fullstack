package org.cloud.notes.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Setter
@Getter
public class AiKeyRequestDto {// 키등록 ,교체요청

	@NotBlank
	@Size(max = 512)
	private String apiKey;
}
