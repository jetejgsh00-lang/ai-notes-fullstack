package org.cloud.notes.service;

import java.util.List;

import org.springframework.web.multipart.MultipartFile;

public interface AiService {
	//노트 요약 서비스
	String summarizeNote(Long userId, Long noteId, String prompt, String previousAnswer, String selectedText);
	//저장된 번호없이, 포스트잇에서 ai에게 내용을 보냄
	String summarizeWidgetDraft(Long userid, String text, List<MultipartFile> images);
}
