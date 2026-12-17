package org.cloud.notes.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
// 회원의 AI API 키를 AES-GCM으로 암호화하고 복호화한다.
public class AiKeyCipher {

	private static final int NONCE_BYTES = 12;
	private static final int TAG_BITS = 128;

	private final SecureRandom random = new SecureRandom();
	private final SecretKeySpec encryptionKey;

	//AI_NOTES_KEY_ENCRYPTION_KEY는 서버가 그 키를 보호하는 데 쓰는 별도의 비밀값
	public AiKeyCipher(@Value("${AI_NOTES_KEY_ENCRYPTION_KEY:}") String encodedKey) {
		byte[] decoded;
		try {
			decoded = Base64.getDecoder().decode(encodedKey.strip());
		} catch (IllegalArgumentException cause) {
			throw new IllegalStateException(
					"AI_NOTES_KEY_ENCRYPTION_KEY는 Base64 형식이어야 합니다.", cause);
		}

		if (decoded.length != 32) {
			throw new IllegalStateException(
					"AI_NOTES_KEY_ENCRYPTION_KEY에 Base64로 인코딩한 32바이트 키를 설정하세요.");
		}

		this.encryptionKey = new SecretKeySpec(decoded, "AES");
	}

	public byte[] encrypt(String apiKey) {//apiKey는 회원이 발급받은 Gemini 키
		//encrypt()와 decrypt() 모두 생성자에서 한 번 검증한 encryptionKey를 사용

		byte[] nonce = new byte[NONCE_BYTES];
		random.nextBytes(nonce);

		try {
			Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
			cipher.init(Cipher.ENCRYPT_MODE, encryptionKey,
					new GCMParameterSpec(TAG_BITS, nonce));

			byte[] encrypted = cipher.doFinal(apiKey.getBytes(StandardCharsets.UTF_8));

			return ByteBuffer.allocate(nonce.length + encrypted.length)
					.put(nonce)
					.put(encrypted)
					.array();
		} catch (GeneralSecurityException e) {
			throw new IllegalStateException("AI API 키를 암호화하지 못했습니다.", e);
		}
	}

	public String decrypt(byte[] encryptedKey) {
		//decrypt()는 encryptedKey에서 nonce와 암호문을 꺼내 복호화

		if (encryptedKey == null || encryptedKey.length <= NONCE_BYTES + TAG_BITS / 8) {
			throw new IllegalArgumentException("저장된 AI API 키 형식이 올바르지 않습니다.");
		}

		ByteBuffer buffer = ByteBuffer.wrap(encryptedKey);

		byte[] nonce = new byte[NONCE_BYTES];//바이트로 쪼개서 담음
		buffer.get(nonce);

		byte[] ciphertext = new byte[buffer.remaining()];
		buffer.get(ciphertext);

		try {//Cipher 암호 복호화 객체
			Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
			// 저장할 때 사용한 nonce로 AES-GCM 복호화를 초기화한다.
			cipher.init(Cipher.DECRYPT_MODE, encryptionKey, new GCMParameterSpec(TAG_BITS, nonce));
			// encryptionKey 복호화에 쓰는 AES 키
			return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
			//복호화 예외처리
		} catch (GeneralSecurityException e) {
			throw new IllegalStateException("저장된 AI API 키를 복호화하지 못했습니다.",e);
		}
	}
}
