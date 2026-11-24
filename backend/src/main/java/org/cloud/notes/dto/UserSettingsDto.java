package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class UserSettingsDto {

	private Long userId;
	private String theme;
	private String shortcuts;
	private LocalDateTime updatedAt;//설정 변경시각
	
}
