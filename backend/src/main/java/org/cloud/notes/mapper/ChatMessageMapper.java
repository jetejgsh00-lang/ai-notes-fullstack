package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.ChatMessageDto;

public interface ChatMessageMapper {

	List<ChatMessageDto> selectMessagesByRoomId(@Param("chatRoomId") Long chatRoomId);
	//체팅방 id로 구분하려고
	
	int insertChatMessage(ChatMessageDto message);
	// 대화방 ID, 역할, 메시지 내용을 DTO로 받아 저장한다.
}
