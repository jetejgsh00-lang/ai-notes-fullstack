package org.cloud.notes.service;

import org.cloud.notes.dto.UserSettingsDto;

public interface SettingsService {

	UserSettingsDto getSettings(Long userId);
	void saveSettings(Long userId, String theme, String shortcuts);
}
