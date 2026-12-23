package org.cloud.notes.dto;

// 화면에는 공급자 이름과 키 등록 여부만 돌려준다.
public record AiKeyStatusDto(
		String provider,
		boolean registered
) {}
