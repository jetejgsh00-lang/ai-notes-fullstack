package org.cloud.notes.service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.UUID;
import java.util.regex.Pattern;

import org.cloud.notes.dto.AiParentCandidateDto;
import org.cloud.notes.dto.AiPageDraftDto;
import org.cloud.notes.mapper.NoteMapper;
import tools.jackson.databind.node.ArrayNode;
import org.cloud.notes.dto.ChatRoomDto;
import org.cloud.notes.dto.ChatMessageDto;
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
import org.cloud.notes.mapper.ChatRoomMapper;
import org.cloud.notes.mapper.ChatMessageMapper;
import org.springframework.transaction.support.TransactionTemplate;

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
	private final NoteMapper noteMapper;
	private final ImageStorageService imageStorageService;
	private final ObjectMapper objectMapper;
	//로그인한 ai키 가져오기
	private final AiKeyService aiKeyService;
	//AI 대화방과 질문,답변 기록들을 저장한다.
	private final ChatRoomMapper chatRoomMapper;
	private final ChatMessageMapper chatMessageMapper;
	private final TransactionTemplate transactionTemplate;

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

		String answer = readGeminiSummary(response);

		// 직접 입력한 프롬프트와 AI 답변을 저장
		if (prompt != null && !prompt.isBlank()) {
		    savePromptHistory(userId, noteId, prompt.strip(), answer);
		}

		return answer;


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

	//대화방, 질문, 답변을 함께 저장
	private void savePromptHistory(Long userId, Long noteId, String prompt, String answer) {
		transactionTemplate.executeWithoutResult(status -> {
			ChatRoomDto room = new ChatRoomDto();
			room.setUserId(userId);
			room.setNoteId(noteId);
			room.setTitle("AI 노트");
			room.setSource("NOTE_PROMPT");
			chatRoomMapper.insertChatRoom(room);

			ChatMessageDto question = new ChatMessageDto();
			question.setChatRoomId(room.getId());
			question.setRole("user");
			question.setContent(prompt);
			chatMessageMapper.insertChatMessage(question);

			ChatMessageDto reply = new ChatMessageDto();
			reply.setChatRoomId(room.getId());
			reply.setRole("assistant");
			reply.setContent(answer);
			chatMessageMapper.insertChatMessage(reply);
			//room.getId()는 대화방을 저장한 뒤 MySQL이 발급한 번호
			//질문과 답변에 이 번호를 넣으면 둘 다 같은 대화방에 묶임
		});
	}

    @Override
    public AiPageProposal proposePage(Long userId, Long noteId, String prompt, String selectedText) {
        NoteDto note = noteService.selectNoteById(noteId, userId);
        if (note == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "자료를 찾을 수 없습니다.");
        }

        // 입력한 저장 경로만 추출하고, 생략된 경로는 화면에서 선택하도록 비워 둔다.
        String instruction = """
                사용자의 요청에 맞춰 새 학습 페이지 초안을 작성하세요.
                JSON 객체만 출력하세요. 필드는 title(문자열), content(마크다운 문자열),
                parentPath(최상위부터 순서대로 나열한 상위 페이지 이름 배열)입니다.
                제목은 사용자가 지정한 제목 또는 본문의 주요 주제를 사용하세요.
                parentPath에는 요청에 명시된 저장 경로만 넣고 '내 자료'는 생략하세요.
                새 페이지 제목은 parentPath에 넣지 마세요. 저장 경로가 없으면 빈 배열을 쓰세요.
                이미지 파일 이름, 마크다운 이미지 태그, 이미지 자리표시자는 본문에 넣지 마세요.
                노트 본문은 참고 자료로만 사용하세요.
                """ + "\n[사용자 요청]\n" + prompt;
        boolean hasSelection = selectedText != null && !selectedText.isBlank();
        String text = hasSelection ? selectedText.strip() : extractSummaryText(note.getContent());

        String apiKey = aiKeyService.requireGeminiKey(userId);
        AiPageDraftDto draft;
        try {
            String answer = readGeminiSummary(requestGeminiSummary(
                    apiKey, note.getTitle(), text, instruction, null, hasSelection));
            String json = answer.replaceFirst("^ *[`]{3}(?:json)?\\s*", "")
                    .replaceFirst("\\s*[`]{3}$", "");
            JsonNode data = objectMapper.readTree(json);
            if (data == null || !data.isObject() || !data.path("content").isTextual()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "페이지 초안 형식이 올바르지 않습니다.");
            }
            String content = data.path("content").asText().strip();
            if (content.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "페이지 초안이 비어 있습니다.");
            }
            String title = data.path("title").asText("").strip();
            if (title.isEmpty()) title = "AI 정리";
            title = title.substring(0, title.offsetByCodePoints(0,
                    Math.min(120, title.codePointCount(0, title.length()))));
            List<String> path = new ArrayList<>();
            for (JsonNode item : data.path("parentPath")) {
                if (item.isTextual()) {
                    String segment = item.asText().strip();
                    if (!segment.isEmpty() && !"내 자료".equals(segment)) path.add(segment);
                }
            }
            draft = new AiPageDraftDto(title, content, List.copyOf(path));
        } catch (JacksonException | RestClientException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 페이지 초안을 만들지 못했습니다.", e);
        }

        savePromptHistory(userId, noteId, prompt.strip(), draft.content());
        AiPageImage image = null;
        String imageError = null;
        if (requestsPageImage(prompt)) {
            try {
                image = generatePageImage(apiKey, prompt, draft);
            } catch (RestClientResponseException e) {
                int status = e.getStatusCode().value();
                log.warn("Gemini page image rejected with HTTP {}", status);
                imageError = switch (status) {
                    case 402, 403 -> "현재 Gemini 키로 이미지 생성을 사용할 수 없어요. 프로젝트 권한과 결제 설정을 확인해 주세요.";
                    case 429 -> "Gemini 이미지 생성 한도에 도달했어요.";
                    default -> "Gemini에서 이미지를 생성하지 못했어요.";
                };
            } catch (RestClientException | ResponseStatusException e) {
                imageError = "Gemini에서 표시할 이미지를 받지 못했어요.";
            }
        }
        return new AiPageProposal(draft, resolveParentCandidates(userId, draft.parentPath()), image, imageError);
    }

    // 프롬프트에서 이미지를 만들어 달라는 요청이 있을 때만 별도 모델을 호출한다.
    private boolean requestsPageImage(String prompt) {
        return Pattern.compile(
                "(?:이미지|삽화|그림|일러스트|사진|도식|image|illustration|diagram)"
                + ".{0,28}(?:생성|만들|그려|넣|추가|포함|generate|create|draw|add|include)"
                + "|(?:generate|create|draw|add|include)\\b.{0,28}\\b(?:image|illustration|diagram)\\b",
                Pattern.CASE_INSENSITIVE | Pattern.DOTALL).matcher(prompt).find();
    }

    private AiPageImage generatePageImage(String apiKey, String prompt, AiPageDraftDto draft) {
        String content = draft.content();
        String instruction = "아래 사용자 요청과 페이지 주제에 맞는 교육용 삽화 한 장을 생성하세요.\n"
                + "요청: " + prompt + "\n제목: " + draft.title() + "\n본문: "
                + content.substring(0, content.offsetByCodePoints(0,
                        Math.min(2500, content.codePointCount(0, content.length()))));
        var payload = Map.of(
                "model", "gemini-3.1-flash-lite-image",
                "input", instruction,
                "store", false,
                "response_format", Map.of("type", "image"));
        JsonNode response = geminiClient.post()
                .uri("/v1beta/interactions")
                .header("x-goog-api-key", apiKey)
                .header("Api-Revision", "2026-05-20")
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(JsonNode.class);
        if (response != null) {
            for (JsonNode step : response.path("steps")) {
                if (!"model_output".equals(step.path("type").asText())) continue;
                for (JsonNode item : step.path("content")) {
                    if (!"image".equals(item.path("type").asText())) continue;
                    String type = item.path("mime_type").asText("");
                    String data = item.path("data").asText("");
                    if (Set.of("image/png", "image/jpeg").contains(type)
                            && !data.isBlank() && data.length() <= 13_000_000) {
                        return new AiPageImage(type, data);
                    }
                }
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Gemini 이미지 응답이 비어 있습니다.");
    }

    @Override
    public Long saveProposedPage(Long userId, Long parentId, String title, String content, MultipartFile image) {
        // 하위 페이지와 부모의 페이지 블록을 한 트랜잭션 안에서 함께 저장한다.
        return transactionTemplate.execute(status -> {
            NoteDto parent = noteMapper.selectNoteByIdForUpdate(parentId, userId);
            if (parent == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "저장할 상위 페이지를 찾을 수 없습니다.");
            }
            ArrayNode blocks = objectMapper.createArrayNode();
            String original = parent.getContent();
            if (original != null && !original.isBlank()) {
                JsonNode parsed = null;
                try {
                    parsed = objectMapper.readTree(original);
                } catch (JacksonException e) {
                    // 블록 도입 이전의 일반 문자열 본문을 그대로 유지한다.
                }
                if (parsed instanceof ArrayNode existing) {
                    blocks = existing;
                } else {
                    blocks.addObject().put("id", UUID.randomUUID().toString())
                            .put("type", "TEXT").put("text", original);
                }
            }
            Long pageId = noteService.createNote(userId, parentId, title, content);
            if (pageId == null) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "하위 페이지를 저장하지 못했습니다.");
            }
            if (image != null) {
                // 생성 파일은 새 페이지의 이미지 경로로 저장하고 본문에 블록을 추가한다.
                ArrayNode childBlocks;
                try {
                    if (!(objectMapper.readTree(content) instanceof ArrayNode parsed)) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "페이지 블록 형식이 올바르지 않습니다.");
                    }
                    childBlocks = parsed;
                } catch (JacksonException e) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "페이지 블록 형식이 올바르지 않습니다.", e);
                }
                String src = imageStorageService.save(userId, pageId, image);
                childBlocks.addObject().put("id", UUID.randomUUID().toString())
                        .put("type", "IMAGE").put("src", src).put("alt", title + " 삽화");
                if (!noteService.updateNote(pageId, userId, title, childBlocks.toString())) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "이미지 블록을 저장하지 못했습니다.");
                }
            }
            blocks.addObject().put("id", UUID.randomUUID().toString())
                    .put("type", "PAGE").put("pageId", pageId);
            if (!noteService.updateNote(parentId, userId, parent.getTitle(), blocks.toString())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "상위 페이지에 링크를 저장하지 못했습니다.");
            }
            return pageId;
        });
    }

	// 경로의 각 단계에서 일치하는 페이지들을 모아 최종 후보를 찾는다.
	private List<AiParentCandidateDto> resolveParentCandidates(
	        Long userId, List<String> parentPath) {

	    if (parentPath == null || parentPath.isEmpty()) {
	        return List.of();
	    }

	    List<NoteDto> notes = noteService.selectNotesByUserId(userId);
	    // 부모가 없는 최상위 자료부터 검색한다.
	    Set<Long> parentIds = Collections.singleton(null);
	    List<NoteDto> matches = List.of();

	    for (String title : parentPath) {
	        Set<Long> currentParentIds = parentIds;

	        matches = notes.stream()
	                .filter(note -> currentParentIds.contains(note.getParentNoteId()))
	                .filter(note -> Objects.equals(note.getTitle(), title))
	                .toList();

	        if (matches.isEmpty()) {
	            return List.of();
	        }

	        // 이름이 같은 후보도 다음 경로 단계까지 모두 따라간다.
	        parentIds = matches.stream()
	                .map(NoteDto::getId)
	                .collect(Collectors.toSet());
	    }

	    return matches.stream()
	            .map(note -> new AiParentCandidateDto(
	                    note.getId(),
	                    note.getTitle(),
	                    List.copyOf(parentPath),
	                    note.getUpdatedAt()
	            ))
	            .toList();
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
