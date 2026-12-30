package org.cloud.notes.service;

import org.cloud.notes.dto.AiContextScope;
import org.cloud.notes.dto.ImageGenerateRequestDto;

import java.util.List;

import org.cloud.notes.dto.AiPageDraftDto;
import org.cloud.notes.dto.AiParentCandidateDto;
import org.cloud.notes.dto.WidgetSummaryDto;
import org.cloud.notes.dto.WidgetSummaryMode;
import org.cloud.notes.dto.SummaryBenchmarkDto;
import org.springframework.web.multipart.MultipartFile;

// 이미지 생성과 페이지 초안 제안, 사용자가 확인한 초안 저장을 구분한다.
public interface AiService {
    default SummaryBenchmarkDto compareSummaryTokens(Long userId, String provider, int copies) {
        return compareSummaryTokens(userId, provider, copies, null);
    }
    SummaryBenchmarkDto compareSummaryTokens(Long userId, String provider, int copies, Long noteId);

    AiPageImage generateImage(Long userId, Long noteId, ImageGenerateRequestDto request);
    AiPageProposal proposePage(Long userId, Long noteId, String prompt, String selectedText, AiContextScope scope);
    Long saveProposedPage(Long userId, Long parentId, String title, String content, MultipartFile image);

    record AiPageProposal(AiPageDraftDto draft, List<AiParentCandidateDto> candidates,
            AiPageImage image, String imageError) {}

    record AiPageImage(String mimeType, String data) {}

	//노트 요약 서비스
	String summarizeNote(
			Long userId, Long noteId, String prompt,
			String previousAnswer, String selectedText,
			String task, AiContextScope scope, String provider);


	//저장된 번호없이, 포스트잇에서 ai에게 내용을 보냄
	WidgetSummaryDto summarizeWidgetDraft(
			Long userid,
			String text,
			List<MultipartFile> images,
			boolean useBoth,
			String prompt,
			String captureFocus,
			WidgetSummaryMode mode);
}
