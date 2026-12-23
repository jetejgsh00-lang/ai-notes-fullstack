package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 인증에 필요한 비밀번호 해시와 권한을 포함한 회원 정보다.
@Getter
@Setter
public class UserDto {
	
	private Long id;
	private String loginId;
	private String email;
	private String passwordHash;
	private String nickname;
	private String role;
	private LocalDateTime createdAt;
	
	
}
