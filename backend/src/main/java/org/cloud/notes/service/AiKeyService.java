package org.cloud.notes.service;

import org.cloud.notes.dto.AiKeyStatusDto;
import org.cloud.notes.dto.StoredAiKeyDto;
import org.cloud.notes.mapper.UserAiKeyMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AiKeyService { // 회원별 Gemini 키의 등록·교체·삭제와 복호화 조회를 처리한다.

	private static final String PROVIDER = "gemini";

	private final UserAiKeyMapper userAiKeyMapper;
	private final AiKeyCipher aiKeyCipher;

	public AiKeyStatusDto getStatus(Long userId) {
		boolean registered = userAiKeyMapper.existsKey(userId, PROVIDER);
		return new AiKeyStatusDto(PROVIDER, registered);
	}
	//saveKey()는 키 앞뒤의 공백을 제거한 뒤 암호화한 값만 DB에 저장
	public void saveKey(Long userId, String apiKey) {
		byte[] encryptedApiKey = aiKeyCipher.encrypt(apiKey.strip());
		userAiKeyMapper.upsertKey(userId, PROVIDER, encryptedApiKey);
	}

	public void deleteKey(Long userId) {
		userAiKeyMapper.deleteKey(userId, PROVIDER);
	}

	//ai킬 조회, 복호화(되돌림)연결
	public String requireGeminiKey(Long userId) {
		StoredAiKeyDto encryptedKey = userAiKeyMapper.selectEncryptedKey(userId, PROVIDER);

		if (encryptedKey == null) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "환경설정에서 Gemini API 키를 먼저 등록해 주세요.");
		}
		return aiKeyCipher.decrypt(encryptedKey.getEncryptedApiKey());
	}

}
