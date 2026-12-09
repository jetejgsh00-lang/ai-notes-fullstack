package org.cloud.notes.service;

import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
// 회원 가입과 계정 정보 조회를 처리한다.
public class MemberServiceImpl implements MemberService{

	private final UserMapper userMapper;
	private final PasswordEncoder passwordEncoder;
	
	@Override
	public UserDto authenticate(String loginId, String password) {
		UserDto user = userMapper.selectByLoginId(loginId);
		if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
			throw new BadCredentialsException("아이디 또는 비밀번호가 올바르지않습니다.");
		}
		return user;
	}//로그인 예외처리 BadCredentialsException
	
	
	@Override
	public void register(String loginId, String email, String password, String nickname) {
		// TODO Auto-generated method stub
		UserDto user = new UserDto();
		user.setLoginId(loginId);
		user.setEmail(email);
		user.setPasswordHash(passwordEncoder.encode(password));
		user.setNickname(nickname);
		
		userMapper.insertUser(user);
	}//회원가입 입력값 넘기기
	
	
}
