package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.ChatMessageDto;
import org.cloud.notes.dto.ChatRequestDto;
import org.cloud.notes.dto.ChatResponseDto;
import org.cloud.notes.dto.ChatRoomDto;

public interface ChatService {
//질문을 처리할 메서드
	
	List<ChatRoomDto> listChatRooms(Long userId);
	
	List<ChatMessageDto> listChatMessages(Long userId, Long chatRoomId);
	
	ChatResponseDto sendMessage(Long userId, ChatRequestDto request);//ai메세지
	
	void deleteChatRoom(Long userId, Long chatRoomId);
}
