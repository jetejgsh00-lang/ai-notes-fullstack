package org.cloud.notes.controller;

import java.security.Principal;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.dto.UserSettingsDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.SettingsService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/settings")
// 로그인 회원의 환경설정을 조회하고 저장한다.
public class SettingsController {

	private final SettingsService settingsService;
	private final UserMapper userMapper;

	@GetMapping
	public UserSettingsDto getSettings(Principal principal) {
		return settingsService.getSettings(currentUserId(principal));
	}

	@PutMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void saveSettings(@RequestBody SettingsRequest request, Principal principal) {
		String theme = request.theme();

		if(!"light".equals(theme) && !"dark".equals(theme) && !"paper".equals(theme) && !"gray".equals(theme)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지않는 테마입니다.");
		}

		settingsService.saveSettings(currentUserId(principal), theme, request.shortcuts());
		//currentUserId누구의 설정인지
		//theme (지원하는 화면 테마인지 검사한 값)
		//request.shortcuts() 단축키설정 null이면 기본으로
	}

	private record SettingsRequest(String theme, String shortcuts) {}


	private Long currentUserId(Principal principal) {

		UserDto user = userMapper.selectByLoginId(principal.getName());

		if(user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}

		return user.getId();

	}
}
