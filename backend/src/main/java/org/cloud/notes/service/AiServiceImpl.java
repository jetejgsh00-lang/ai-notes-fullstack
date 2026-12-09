package org.cloud.notes.service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

import org.cloud.notes.dto.NoteDto;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
// 저장된 노트와 위젯의 메모·캡처를 Gemini로 정리한다.
@Service
@RequiredArgsConstructor
public class AiServiceImpl implements AiService{
    private static final Logger log = LoggerFactory.getLogger(AiServiceImpl.class);

	private final NoteService noteService;
	private final ObjectMapper objectMapper;
	//로그인한 ai키 가져오기
	private final AiKeyService aiKeyService;
	// Gemini 요청에 사용할 HTTP 클라이언트다.
	private final RestClient geminiClient = RestClient.builder()
			.baseUrl("https://generativelanguage.googleapis.com")
			.build();


	@Override
	public String summarizeNote(Long userId, Long noteId, String prompt, String previousAnswer, String selectedText) {
		NoteDto note = noteService.selectNoteById(noteId, userId);
		//selectNoteById(noteId, userId)에 자료 번호와 회원 번호를 함께 넘겨서 본인 자료만 조회
		if (note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "요약할 자료를 찾을수 없습니다.");
		}

		// 선택 범위가 있으면 해당 내용만 AI에 보낸다.
        boolean hasSelection = selectedText != null && !selectedText.isBlank();
        String summaryInput = hasSelection ? selectedText.strip() : extractSummaryText(note.getContent());

		if (summaryInput.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "요약할 텍스트가 없습니다.");
		}

		// 요청한 회원의 Gemini 키를 불러온다.
		String apiKey = aiKeyService.requireGeminiKey(userId);
		// Gemini에 노트 내용을 보내고 응답을 받는다.
		JsonNode response;
		try {
			response = requestGeminiSummary(apiKey, note.getTitle(), summaryInput, prompt, previousAnswer, hasSelection);
		} catch (RestClientResponseException e) {
            log.warn("Gemini summary request rejected with HTTP {}", e.getStatusCode().value());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini 요약 요청에 실패했습니다.");
        } catch (RestClientException e) {
            log.warn("Gemini summary request failed ({})", e.getClass().getSimpleName());
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini 요약 요청에 실패했습니다.");
		}

		return readGeminiSummary(response);

	}
	@Override
	public String summarizeWidgetDraft(Long userid, String text, List<MultipartFile> images) {

		if (text.isBlank() && images.isEmpty()) {
			throw new ResponseStatusException(
					HttpStatus.BAD_REQUEST, "정리할 메모나 캡처가 없습니다."
					);
		}

		List<Map<String, Object>> parts = new ArrayList<>();
		parts.add(Map.of("text",
				"메모와 캡처의 내용을 마크다운으로 정리해 주세요. "
				+ "원문의 주된 언어를 유지하고, 제목과 핵심 내용을 구분해 주세요. "
				+ "읽기 어려운 부분은 추측하지 마세요."
				+"\n\n[메모]\n" + text
				));

		for (MultipartFile image : images) {
			if (image.isEmpty() || !"image/png".equals(image.getContentType())) {
				throw new ResponseStatusException(
						HttpStatus.BAD_REQUEST, "비어 있지 않은 PNG 캡처만 첨부할 수 있습니다."
						);
			}

			try {
				String encoded = Base64.getEncoder().encodeToString(image.getBytes());
				parts.add(Map.of("inline_data", Map.of(
						"mime_type", "image/png",
						"data", encoded
						)));
			} catch (IOException e) {
				throw new ResponseStatusException(
						HttpStatus.BAD_REQUEST, "첨부파일을 읽지 못했습니다.", e
						);

			}
		}

		String apiKey = aiKeyService.requireGeminiKey(userid);

		try {
			return readGeminiSummary(requestGemini(apiKey, parts));
		} catch (RestClientResponseException e) {
			log.warn("Gemini widget summary rejected with HTTP {}", e.getStatusCode().value());
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini 포스트잇 정리 요청에 실패했습니다.");
		} catch (RestClientException e) {
			log.warn("Gemini widget summary failed ({})", e.getClass().getSimpleName());
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini 포스트잇 정리 요청에 실패했습니다.");
		}
	}

	private String readGeminiSummary(JsonNode response) {
		StringBuilder summary = new StringBuilder();
		if (response != null) {
			JsonNode parts = response.path("candidates").path(0)
					.path("content").path("parts");

			for (JsonNode part : parts) {
				if (!part.path("thought").asBoolean(false)) {
					summary.append(part.path("text").asText(""));
				}
			}
		}

	if (summary.toString().isBlank()) {
        log.warn("Gemini summary response had no visible text");
		throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"Gemini가 요약문을 반환하지 않았습니다.");
	}

	return summary.toString().strip();
	}


	//요청
	private JsonNode requestGeminiSummary(
            String apiKey, String noteTitle, String summaryInput, String prompt, String previousAnswer, boolean hasSelection) {
        String instruction = prompt == null || prompt.isBlank()
                ? "아래 노트의 핵심 내용을 한국어로 요약해 주세요."
                : prompt.strip();
        // 제목을 본문과 함께 요약 맥락으로 전달한다.
        String title = noteTitle == null || noteTitle.isBlank() ? "제목 없음" : noteTitle.strip();
        String contextLabel = hasSelection ? "[선택한 본문]" : "[노트 본문]";
        String message = instruction + "\n\n[노트 제목]\n" + title + "\n\n"
                + contextLabel + "\n" + summaryInput;
        if (previousAnswer != null && !previousAnswer.isBlank()) {
            message += "\n\n[직전 AI 답변]\n" + previousAnswer.strip();
        }

        return requestGemini(apiKey, List.of(Map.of("text", message)));
	}


	private JsonNode requestGemini(String apiKey, List<Map<String, Object>> parts) {
		//메모나 캡처 같은 입력을 Gemini에 보내고, 응답 JSON을 돌려주는 메서드
		var requestBody = Map.of(
				"contents", List.of(Map.of("parts", parts))//보낼 텍스트와 이미지
				);
		return geminiClient.post()//로그인한 회원의 API 키를 헤더에 담아 Gemini에 요청
				.uri("/v1beta/models/gemini-3.1-flash-lite:generateContent")
				.header("x-goog-api-key", apiKey)
				.contentType(MediaType.APPLICATION_JSON)
				.body(requestBody)
				.retrieve()
				.body(JsonNode.class);//돌아온 응답을 Java에서 읽을 수 있는 JsonNode로 변환
	}

	private String extractSummaryText(String content) {
		//저장된 노트의 블록 JSON에서 Gemini에 보낼 글을 뽑는 함수
		if (content == null || content.isBlank()) {
			return "";
		}

		JsonNode blocks;
		try {
			blocks = objectMapper.readTree(content);
			//objectMapper.readTree(content)는 문자열을 JSON으로 읽음
		} catch (JacksonException e) {
			return content.strip();
		}

		if (blocks == null || !blocks.isArray()) {
			return content.strip();
		}

		StringBuilder text = new StringBuilder();
		//본문·제목·코드와 표의 셀 내용을 글로 뽑는것
		for (JsonNode block : blocks) {

			switch (block.path("type").asText()) {

				case "TEXT", "HEADING", "CODE" -> { // 텍스트가 있는 블록에서 본문을 추출한다.
					String value = block.path("text").asText("").strip();
					if (!value.isEmpty()) {
						text.append(value).append('\n');
					}
				}
				case "TABLE" -> {//표정리
					for (JsonNode row : block.path("cells")) {
						StringBuilder line = new StringBuilder();
						for (JsonNode cell : row) {
							if(!line.isEmpty()) line.append(" | ");
							line.append(cell.asText(""));
						}
						text.append(line).append('\n');
					}
				}
				default -> { }
			}
		}

		return text.toString().strip();
	}
}
