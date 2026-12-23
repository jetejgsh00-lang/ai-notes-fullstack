package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.ChatMessageDto;
import org.cloud.notes.dto.ChatRequestDto;
import org.cloud.notes.dto.ChatResponseDto;
import org.cloud.notes.dto.ChatRoomDto;
import org.cloud.notes.mapper.ChatMessageMapper;
import org.cloud.notes.mapper.ChatRoomMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
// 회원 소유 대화방과 메시지의 조회·삭제를 처리한다.
public class ChatServiceImpl implements ChatService{

	private final ChatRoomMapper chatRoomMapper;
	private final ChatMessageMapper chatMessageMapper;
	
	@Override
	public List<ChatRoomDto> listChatRooms(Long userId) {
	    return chatRoomMapper.selectChatRoom(userId);
	}

	@Override
	public List<ChatMessageDto> listChatMessages(Long userId, Long chatRoomId) {
	    if (chatRoomMapper.selectChatRoomById(chatRoomId, userId) == null) {
	        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
	    }//DB에서 회원번호와 방번호가 일치하는 대화방을 찾음

	    return chatMessageMapper.selectMessagesByRoomId(chatRoomId);
	}

	@Override
	public void deleteChatRoom(Long userId, Long chatRoomId) {
	    if (chatRoomMapper.deleteChatRoom(chatRoomId, userId) == 0) {
	        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
	    }//일치하는 대화방을 찾아서 삭제
	}

    // 일반 채팅 전송은 아직 구현되지 않아 501로 응답한다.
    @Override
    public ChatResponseDto sendMessage(Long userId, ChatRequestDto request) {
        throw new ResponseStatusException(
                HttpStatus.NOT_IMPLEMENTED, "AI 메시지 전송은 아직 준비 중입니다.");
    }
}