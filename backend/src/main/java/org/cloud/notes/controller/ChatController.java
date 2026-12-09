package org.cloud.notes.controller;

import java.security.Principal;
import java.util.List;

import org.cloud.notes.dto.ChatMessageDto;
import org.cloud.notes.dto.ChatRoomDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.ChatService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/chat/rooms")
// 회원의 대화방과 메시지를 조회하고 대화방을 삭제한다.
public class ChatController {

	private final ChatService chatService;
	private final UserMapper userMapper;
	// Principal에서 현재 요청을 보낸 회원의 로그인 아이디를 확인한다.
	@GetMapping
	public List<ChatRoomDto> listChatRooms(Principal principal) {//내대화방목록
		return chatService.listChatRooms(currentUserId(principal));
	}

	@GetMapping("/{chatRoomId}/messages")//방안의 메시지 조회
	public List<ChatMessageDto> listChatMessages(@PathVariable("chatRoomId") Long chatRoomId, Principal principal) {
		return chatService.listChatMessages(currentUserId(principal), chatRoomId);
	}
	
	@DeleteMapping("/{chatRoomId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)//메서드가 끝나고 응답
	public void deleteChatRoom(@PathVariable("chatRoomId") Long chatRoomId, Principal principal) {
		chatService.deleteChatRoom(currentUserId(principal), chatRoomId);//내대화방 삭제
	}
	
	private Long currentUserId(Principal principal) {//로그인 id로 회원번호 찾기
		UserDto user = userMapper.selectByLoginId(principal.getName());
		
		if(user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}

		return user.getId();
	}
	//Principal 로그인 사용자를 알려줌(매개변수로 지정해서 사용자만의 대화방을 조율)
}
