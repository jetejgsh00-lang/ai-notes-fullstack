package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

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
