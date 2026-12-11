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
public class AiKeyService { // 회원별 AI 키의 등록·교체·삭제와 복호화 조회를 처리한다.

	private static final String PROVIDER = "gemini";

	private final UserAiKeyMapper userAiKeyMapper;
	private final AiKeyCipher aiKeyCipher;

	public AiKeyStatusDto getStatus(Long userId, String provider) {
        validateProvider(provider);
		boolean registered = userAiKeyMapper.existsKey(userId, provider);
		return new AiKeyStatusDto(provider, registered);
	}
	//saveKey()는 키 앞뒤의 공백을 제거한 뒤 암호화한 값만 DB에 저장
	public void saveKey(Long userId, String provider, String apiKey) {
        validateProvider(provider);
		String normalizedKey = apiKey.strip();
        if ("groq".equals(provider) && !isGroqKey(normalizedKey)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Groq Console에서 발급한 API 키를 입력해 주세요.");
        }
        byte[] encryptedApiKey = aiKeyCipher.encrypt(normalizedKey);
		userAiKeyMapper.upsertKey(userId, provider, encryptedApiKey);
	}

	public void deleteKey(Long userId, String provider) {
        validateProvider(provider);
		userAiKeyMapper.deleteKey(userId, provider);
	}

    // 허용된 서비스 이름만 키 저장소에서 사용한다.
    private void validateProvider(String provider) {
        if (!PROVIDER.equals(provider) && !"groq".equals(provider)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "지원하지 않는 AI 서비스입니다.");
        }
    }

    // Gemini 요청에 사용할 키를 복호화한다.
	public String requireGeminiKey(Long userId) {
		StoredAiKeyDto encryptedKey = userAiKeyMapper.selectEncryptedKey(userId, PROVIDER);

		if (encryptedKey == null) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "환경설정에서 Gemini API 키를 먼저 등록해 주세요.");
		}
		return aiKeyCipher.decrypt(encryptedKey.getEncryptedApiKey());
	}



	//로그인한 회원의 Groq 키를 읽고 복호화
	public String requireGroqKey(Long userId) {
		StoredAiKeyDto encryptedKey =
				userAiKeyMapper.selectEncryptedKey(userId, "groq");

		if (encryptedKey == null) {
			throw new ResponseStatusException(
					HttpStatus.CONFLICT,
					"환경설정에서 Groq API 를 먼저 등록해 주세요."
					);
		}

		String apiKey = aiKeyCipher.decrypt(encryptedKey.getEncryptedApiKey());
        if (!isGroqKey(apiKey)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "환경설정에서 Groq API 키를 다시 등록해 주세요.");
        }
        return apiKey;
	}



    // 발급된 키 형식만 인증 헤더에 넣는다.
    private boolean isGroqKey(String apiKey) {
        return apiKey.matches("gsk_[A-Za-z0-9_-]+");
    }
}
