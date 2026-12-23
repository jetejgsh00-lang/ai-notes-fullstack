package org.cloud.notes.mapper;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.UserSettingsDto;

// 회원 번호로 환경설정을 조회하고 저장한다.
public interface UserSettingsMapper {

	UserSettingsDto selectByUserId(@Param("userId") Long userId);//단축키설정
	int saveSettings(UserSettingsDto settings);
}
