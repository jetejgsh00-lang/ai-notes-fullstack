package org.cloud.notes.dto;

public record RegisterRequestDto (//회원가입에서 받는값//받아야할 값만 받으려고
	String loginId,
	String email,
	String password,
	String nickname
	
){}
