package org.cloud.notes.mapper;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.StoredAiKeyDto;

public interface UserAiKeyMapper {
	//회원 키등록
	boolean existsKey(@Param("userId")Long userId, @Param("provider") String provider);
	//ai노트요약 읽기
	StoredAiKeyDto selectEncryptedKey(@Param("userId") Long userId, @Param("provider") String provider);
	//처음이면 등록, 등록하면 교체, -> 서버에서 암호화해서넘김
	int upsertKey(@Param("userId") Long userId, @Param("provider") String provider, @Param("encryptedApiKey") byte[] encryptedApiKey);
	//키삭제
	int deleteKey(@Param("userId") Long userId, @Param("provider")String provider);


}
