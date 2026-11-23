package org.cloud.notes.service;

import org.cloud.notes.dto.UserDto;

public interface MemberService {

	void register(String loginId, String email, String password, String nickname);
	//비밀번호를 헤시하고 user호출
	UserDto authenticate(String loginId, String password);
	//로그인 id로 회원을 찾고 비밀번호확인(로그인 응답에서는passwordHash포함)
}
