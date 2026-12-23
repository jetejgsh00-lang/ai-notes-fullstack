package org.cloud.notes.service;

import org.cloud.notes.dto.UserSettingsDto;

// 회원별 테마와 단축키를 불러오고 변경 사항을 저장한다.
public interface SettingsService {

	UserSettingsDto getSettings(Long userId);
	void saveSettings(Long userId, String theme, String shortcuts);
}
