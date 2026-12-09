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
	private final String encodedKey;
	//AI_NOTES_KEY_ENCRYPTION_KEY는 서버가 그 키를 보호하는 데 쓰는 별도의 비밀값
	public AiKeyCipher(@Value("${AI_NOTES_KEY_ENCRYPTION_KEY:}") String encodedKey) {
		this.encodedKey = encodedKey;
	}

	public byte[] encrypt(String apiKey) {//apiKey는 회원이 발급받은 Gemini 키
		byte[] key = Base64.getDecoder().decode(encodedKey);

		if (key.length != 32) {
			throw new IllegalStateException(
					"AI 키 암호화 환경 변수에 Base64로 인코딩한 32바이트 키를 설정해 주세요."
					);
		}

		byte[] nonce = new byte[NONCE_BYTES];
		random.nextBytes(nonce);

		try {
			Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
			cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"),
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
		byte[] key = Base64.getDecoder().decode(encodedKey);
		if (key.length != 32) {
			throw new IllegalStateException("AI 키 암호화 환경 변수에 Base64로 인코딩한 32바이트 키를 설정해 주세요.");
		}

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
			cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, nonce));

			return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
			//복호화 예외처리
		} catch (GeneralSecurityException e) {
			throw new IllegalStateException("저장된 AI API 키를 복호화하지 못했습니다.",e);
		}
	}
}
