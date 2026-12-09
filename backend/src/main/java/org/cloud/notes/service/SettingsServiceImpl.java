package org.cloud.notes.service;

import org.cloud.notes.dto.UserSettingsDto;
import org.cloud.notes.mapper.UserSettingsMapper;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
// 회원별 환경설정의 기본값과 저장값을 관리한다.
public class SettingsServiceImpl implements SettingsService {

	private final UserSettingsMapper userSettingsMapper;
	
	
	@Override
	public UserSettingsDto getSettings(Long userId) {//조회
		UserSettingsDto settings = userSettingsMapper.selectByUserId(userId);
		//해당회원 설정을 DB에서 찾고 설정이 없다면 기본테마light를 반환
		if(settings == null) {
			settings = new UserSettingsDto();
			settings.setUserId(userId);
			settings.setTheme("light");
		}
		return settings;
	}
	
	@Override
	public void saveSettings(Long userId, String theme, String shortcuts) {//저장
		
		UserSettingsDto settings = new UserSettingsDto();
		//새Dto에 회원번호,테마,단축키 담기
		settings.setUserId(userId);
		settings.setTheme(theme);
		settings.setShortcuts(shortcuts);
		
		userSettingsMapper.saveSettings(settings);//DB저장
	}
}
