package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.ChatRoomDto;

public interface ChatRoomMapper {

	List<ChatRoomDto>selectChatRoom(@Param("userId") Long userId);
	
	//기존 본인의 것인지 확인
	ChatRoomDto selectChatRoomById(@Param("id") Long id, @Param("userId") Long userId);
	
	int insertChatRoom(ChatRoomDto chatRoom);
	
	int updateChatRoom(@Param("id") Long id, @Param("userId") Long userId);
	
	int deleteChatRoom(@Param("id") Long id, @Param("userId") Long userId);
}
