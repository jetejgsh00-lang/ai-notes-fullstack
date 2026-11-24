package org.cloud.notes.mapper;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.UserSettingsDto;

public interface UserSettingsMapper {

	UserSettingsDto selectByUserId(@Param("userId") Long userId);//단축키설정
	int saveSettings(UserSettingsDto settings);
}
