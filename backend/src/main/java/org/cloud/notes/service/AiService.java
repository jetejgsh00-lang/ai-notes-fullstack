package org.cloud.notes.service;

public interface AiService {
	//노트 요약 서비스
	String summarizeNote(Long userId, Long noteId, String prompt, String previousAnswer, String selectedText);

}
