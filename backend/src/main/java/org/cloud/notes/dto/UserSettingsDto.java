package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 회원별 테마와 단축키 설정을 마지막 변경 시각과 함께 담는다.
@Getter
@Setter
public class UserSettingsDto {

	private Long userId;
	private String theme;
	private String shortcuts;
	private LocalDateTime updatedAt;//설정 변경시각
	
}
