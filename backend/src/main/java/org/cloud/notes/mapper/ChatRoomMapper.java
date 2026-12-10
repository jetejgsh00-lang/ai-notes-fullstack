package org.cloud.notes.mapper;

import java.time.LocalDateTime;
import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.ChatRoomDto;
import org.cloud.notes.dto.AiPromptHistoryDto;

public interface ChatRoomMapper {

	List<ChatRoomDto>selectChatRoom(@Param("userId") Long userId);

	//기존 본인의 것인지 확인
	ChatRoomDto selectChatRoomById(@Param("id") Long id, @Param("userId") Long userId);

	int insertChatRoom(ChatRoomDto chatRoom);

	int updateChatRoom(@Param("id") Long id, @Param("userId") Long userId);

	int deleteChatRoom(@Param("id") Long id, @Param("userId") Long userId);

	//기준 시각보다 오래된 AI 노트 기록을 삭제 한다.
	int deleteExpiredPromptHistory(@Param("cutoff") LocalDateTime cutoff);

    List<AiPromptHistoryDto> selectPromptHistory(
            @Param("userId") Long userId, @Param("noteId") Long noteId,
            @Param("beforeId") Long beforeId, @Param("limit") int limit);
}
