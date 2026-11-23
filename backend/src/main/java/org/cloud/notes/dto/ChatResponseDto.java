package org.cloud.notes.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;

//사용자가 질문하고 서버가 리엑트에 돌려줌
@Getter
@AllArgsConstructor
public class ChatResponseDto {

	private final Long chatRoomId;
	private final ChatMessageDto assistantMessage;
}
