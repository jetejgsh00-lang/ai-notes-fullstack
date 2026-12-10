package org.cloud.notes.service;

import org.cloud.notes.dto.AiContextScope;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

import org.cloud.notes.dto.AiParentCandidateDto;
import org.cloud.notes.dto.AiPageDraftDto;
import org.cloud.notes.mapper.NoteMapper;
import tools.jackson.databind.node.ArrayNode;
import org.cloud.notes.dto.ChatRoomDto;
import org.cloud.notes.dto.ChatMessageDto;
import org.cloud.notes.dto.NoteDto;
import org.springframework.beans.factory.annotation.Value;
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

    private static final String SPEC = loadSpec();
    private static final String GEMINI_UNAVAILABLE = "Gemini가 일시적으로 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.";

    private static String loadSpec() {
        try (var input = AiServiceImpl.class.getResourceAsStream("/ai/spec.md")) {
            return new String(Objects.requireNonNull(input).readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
        } catch (IOException e) {
            throw new IllegalStateException("AI spec could not be read", e);
        }
    }

    // 작업에 해당하는 섹션만 Gemini에 보낸다.
    private static String rules(String task) {
        return SPEC.split("## " + task + "\n", 2)[1].split("\n## ", 2)[0].strip();
    }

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
    @Value("${ai.gemini.text-model:gemini-3.5-flash-lite}")
    private String geminiTextModel = "gemini-3.5-flash-lite";

	private final RestClient geminiClient = RestClient.builder()
			.baseUrl("https://generativelanguage.googleapis.com")
			.build();


	@Override
	public String summarizeNote(Long userId, Long noteId, String prompt, String previousAnswer, String selectedText, String task, AiContextScope scope) {
		NoteDto note = noteService.selectNoteById(noteId, userId);
		//selectNoteById(noteId, userId)에 자료 번호와 회원 번호를 함께 넘겨서 본인 자료만 조회
		if (note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "요약할 자료를 찾을수 없습니다.");
		}

		// 선택 범위가 있으면 해당 내용만 AI에 보낸다.
        boolean hasSelection = selectedText != null && !selectedText.isBlank();
        String mode = "quiz".equals(task) || "edit".equals(task) ? task : "summary";
        boolean followUp = previousAnswer != null && !previousAnswer.isBlank();
        String summaryInput = resolveGeminiContext(note.getContent(), prompt, selectedText, followUp, !"quiz".equals(mode), scope);
        hasSelection = hasSelection && (scope == null || scope.mode() == AiContextScope.Mode.SELECTION
                || scope.mode() == AiContextScope.Mode.SELECTION_CONTEXT);

		if (summaryInput.isBlank() && !followUp) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "요약할 텍스트가 없습니다.");
		}

		// 요청한 회원의 Gemini 키를 불러온다.
		String apiKey = aiKeyService.requireGeminiKey(userId);
		// Gemini에 노트 내용을 보내고 응답을 받는다.
		JsonNode response;
		try {
			String command = prompt == null || prompt.isBlank()
                    ? ("summary".equals(mode) ? "Summarize the supplied text." : "")
                    : prompt.strip();
            response = requestGeminiSummary(apiKey, note.getTitle(), summaryInput,
                    rules(mode) + (command.isEmpty() ? "" : "\n[Request] " + command), previousAnswer, hasSelection);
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
				rules("widget") + "\n[Memo]\n" + text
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
    public AiPageProposal proposePage(Long userId, Long noteId, String prompt, String selectedText, AiContextScope scope) {
        NoteDto note = noteService.selectNoteById(noteId, userId);
        if (note == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "자료를 찾을 수 없습니다.");
        }

        // 입력한 저장 경로만 추출하고, 생략된 경로는 화면에서 선택하도록 비워 둔다.
        String instruction = rules("page") + "\n[Request] " + prompt.strip();
        boolean hasSelection = selectedText != null && !selectedText.isBlank();
        String text = resolveGeminiContext(note.getContent(),
                SOURCE_REQUEST.matcher(prompt.toLowerCase(Locale.ROOT)).find() ? prompt : "", selectedText, false, true, scope);
        hasSelection = hasSelection && (scope == null || scope.mode() == AiContextScope.Mode.SELECTION
                || scope.mode() == AiContextScope.Mode.SELECTION_CONTEXT);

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
        var byId = notes.stream().collect(Collectors.toMap(NoteDto::getId, note -> note));
        List<AiParentCandidateDto> candidates = new ArrayList<>();
        // 사용자가 말한 경로가 페이지 전체 경로의 끝과 일치하는 후보를 모은다.
        for (NoteDto note : notes) {
            if (!Objects.equals(note.getTitle(), parentPath.getLast())) continue;
            List<String> path = new ArrayList<>();
            Set<Long> seen = new HashSet<>();
            for (NoteDto parent = note; parent != null && seen.add(parent.getId());
                    parent = parent.getParentNoteId() == null ? null : byId.get(parent.getParentNoteId())) {
                path.add(parent.getTitle());
            }
            Collections.reverse(path);
            if (path.size() >= parentPath.size() &&
                    path.subList(path.size() - parentPath.size(), path.size()).equals(parentPath)) {
                candidates.add(new AiParentCandidateDto(note.getId(), note.getTitle(), path, note.getUpdatedAt()));
            }
        }
        return candidates;
	}



	//요청
	private JsonNode requestGeminiSummary(
            String apiKey, String noteTitle, String summaryInput, String prompt, String previousAnswer, boolean hasSelection) {
        // 제목을 본문과 함께 요약 맥락으로 전달한다.
        String title = noteTitle == null || noteTitle.isBlank() ? "제목 없음" : noteTitle.strip();
        String contextLabel = hasSelection ? "[Selection]" : "[Source]";
        String message = prompt + "\n[Title] " + title;
        if (!summaryInput.isBlank()) message += "\n" + contextLabel + "\n" + summaryInput;
        if (previousAnswer != null && !previousAnswer.isBlank()) {
            message += "\n\n[Previous answer]\n" + previousAnswer.strip();
        }

        return requestGemini(apiKey, List.of(Map.of("text", message)));
	}


	private JsonNode requestGemini(String apiKey, List<Map<String, Object>> parts) {
		//메모나 캡처 같은 입력을 Gemini에 보내고, 응답 JSON을 돌려주는 메서드
		var requestBody = Map.of(
				"contents", List.of(Map.of("parts", parts))//보낼 텍스트와 이미지
				);
		long start = System.nanoTime();
        JsonNode response = retryGeminiUnavailable(() -> geminiClient.post()
                .uri("/v1beta/models/{model}:generateContent", geminiTextModel)
				.header("x-goog-api-key", apiKey)
				.contentType(MediaType.APPLICATION_JSON)
				.body(requestBody)
				.retrieve()
				.body(JsonNode.class));
        // 요청 원문 없이 모델 토큰 수와 응답 시간을 남긴다.
        if (response != null) {
            int chars = parts.stream().map(part -> part.get("text")).filter(String.class::isInstance)
                    .mapToInt(value -> ((String) value).length()).sum();
            log.info("Gemini model={} inputChars={} inputTokens={} elapsedMs={}", geminiTextModel, chars,
                    response.path("usageMetadata").path("promptTokenCount").asInt(-1),
                    (System.nanoTime() - start) / 1_000_000);
        }
        return response;
	}

    private JsonNode retryGeminiUnavailable(Supplier<JsonNode> request) {
        // Gemini의 일시적 503만 최대 두 차례 짧게 재시도한다.
        for (int attempt = 0; ; attempt++) {
            try {
                return request.get();
            } catch (RestClientResponseException error) {
                if (error.getStatusCode().value() != 503) throw error;
                if (attempt == 2) {
                    log.warn("Gemini model={} unavailable after {} attempts", geminiTextModel, attempt + 1);
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, GEMINI_UNAVAILABLE);
                }
                long delay = (350L << attempt) + ThreadLocalRandom.current().nextLong(100);
                log.warn("Gemini model={} returned 503; retry {} in {} ms", geminiTextModel, attempt + 1, delay);
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, GEMINI_UNAVAILABLE, interrupted);
                }
            }
        }
    }

    private String resolveGeminiContext(String content, String prompt, String selectedText,
            boolean followUp, boolean preserveStructure, AiContextScope scope) {
        if (scope == null) return selectGeminiContext(content, prompt, selectedText, followUp, preserveStructure);
        if (scope.mode() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "보낼 범위를 골라 주세요.");
        return switch (scope.mode()) {
            case NOTE -> selectGeminiContext(content, "", null, false, preserveStructure);
            case SELECTION, SELECTION_CONTEXT -> {
                if (selectedText == null || selectedText.isBlank()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "본문을 선택해 주세요.");
                }
                yield scope.mode() == AiContextScope.Mode.SELECTION ? selectedText.strip()
                        : selectGeminiContext(content, "context", selectedText, false, preserveStructure);
            }
            case PREVIOUS -> {
                if (!followUp) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "직전 답변이 없습니다.");
                yield "";
            }
            case SECTION -> selectSection(content, scope.headingId(), preserveStructure);
            case BLOCKS -> selectBlocks(content, scope.blockIds(), preserveStructure);
        };
    }

    // 관련 본문은 요청에 들어 있는 블록 ID와 현재 저장된 노트만 대조한다.
    private String selectBlocks(String content, List<String> ids, boolean preserveStructure) {
        if (content != null && ids != null && !ids.isEmpty()) {
            try {
                JsonNode blocks = objectMapper.readTree(content);
                if (blocks != null && blocks.isArray()) {
                    Set<String> remaining = new HashSet<>(ids);
                    StringBuilder result = new StringBuilder();
                    for (int i = 0; i < blocks.size() && !remaining.isEmpty(); i++) {
                        if (remaining.remove(blocks.get(i).path("id").asText())) {
                            result.append(formatNoteBlocks(blocks, i, i + 1, preserveStructure)).append("\n");
                        }
                    }
                    if (remaining.isEmpty() && !result.toString().isBlank()) return result.toString().strip();
                }
            } catch (JacksonException ignored) {
                // 아래에서 오래된 범위에 공통 오류를 반환한다.
            }
        }
        throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "저장된 범위가 바뀌었어요. 범위를 다시 선택해 주세요.");
    }

    private String selectSection(String content, String headingId, boolean preserveStructure) {
        if (content != null && headingId != null && !headingId.isBlank()) {
            try {
                JsonNode blocks = objectMapper.readTree(content);
                if (blocks != null && blocks.isArray()) {
                    for (int i = 0; i < blocks.size(); i++) {
                        JsonNode block = blocks.get(i);
                        if ("HEADING".equals(block.path("type").asText()) && headingId.equals(block.path("id").asText())) {
                            return formatSection(blocks, i, preserveStructure);
                        }
                    }
                }
            } catch (JacksonException ignored) {
                // 저장된 본문이 바뀌었으면 요청 범위를 다시 선택하게 한다.
            }
        }
        throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "저장된 소제목을 찾을 수 없어요. 범위를 다시 선택해 주세요.");
    }

    private String formatSection(JsonNode blocks, int start, boolean preserveStructure) {
        int level = blocks.get(start).path("level").asInt(1);
        int end = start + 1;
        while (end < blocks.size() && (!"HEADING".equals(blocks.get(end).path("type").asText()) ||
                blocks.get(end).path("level").asInt(1) > level)) end++;
        return formatNoteBlocks(blocks, start, end, preserveStructure);
    }

    private static final Pattern CONTEXT_REQUEST = Pattern.compile(
            "문맥|맥락|앞뒤|전후|context|surrounding");
    private static final Pattern FULL_NOTE = Pattern.compile(
            "전체|전부|원본 형태|whole note|entire note|full note");
    private static final Pattern REWRITE_ANSWER = Pattern.compile(
            "짧게|간결하게|쉽게|쉽게 풀어|간단하게|다시 써|shorter|simpler|rewrite|rephrase|concise");
    private static final Pattern SOURCE_REQUEST = Pattern.compile(
            "원본|원문|본문|소제목|노트에서|표에서|코드에서|선택|source|original|section|selection");

    // 선택 범위, 명시한 단원, 이어 묻기 여부를 기준으로 필요한 본문만 고른다.
    private String selectGeminiContext(String content, String prompt, String selectedText,
            boolean followUp, boolean preserveStructure) {
        String query = prompt == null ? "" : prompt.toLowerCase(Locale.ROOT);
        String selected = selectedText == null ? "" : selectedText.strip();
        boolean answerOnly = followUp && REWRITE_ANSWER.matcher(query).find() &&
                !SOURCE_REQUEST.matcher(query).find() && !FULL_NOTE.matcher(query).find();
        if (!selected.isEmpty() && !CONTEXT_REQUEST.matcher(query).find()) return answerOnly ? "" : selected;
        if (content == null || content.isBlank()) return selected;

        JsonNode blocks;
        try {
            blocks = objectMapper.readTree(content);
        } catch (JacksonException e) {
            return answerOnly ? "" : selected.isEmpty() ? content.strip() : selected;
        }
        if (blocks == null || !blocks.isArray()) return answerOnly ? "" : selected.isEmpty() ? content.strip() : selected;
        if (!selected.isEmpty() && !answerOnly) {
            int found = -1;
            for (int i = 0; i < blocks.size(); i++) {
                if (!blocks.get(i).path("text").asText("").contains(selected)) continue;
                if (found >= 0) return selected; // 같은 문구가 여러 곳에 있으면 선택만 전송한다.
                found = i;
            }
            return found < 0 ? selected : selected + "\n[Surrounding context]\n" +
                    formatNoteBlocks(blocks, Math.max(0, found - 1), Math.min(blocks.size(), found + 2), true);
        }
        if (!FULL_NOTE.matcher(query).find()) {
            int heading = matchingHeading(blocks, query);
            if (heading >= 0) {
                return formatSection(blocks, heading, preserveStructure);
            }
            if (answerOnly) return "";
            if (followUp) {
                Set<String> keywords = Pattern.compile("[\\p{L}\\p{N}]{2,}").matcher(query).results()
                        .map(match -> match.group()).filter(word -> !Set.of("원본", "원문", "본문", "내용", "질문",
                                "알려줘", "설명해", "에서", "무엇", "관련", "부분", "the", "what", "source").contains(word))
                        .collect(Collectors.toSet());
                StringBuilder relevant = new StringBuilder();
                for (int i = 0, matched = 0; i < blocks.size() && matched < 4; i++) {
                    JsonNode item = blocks.get(i);
                    String value = ("TABLE".equals(item.path("type").asText())
                            ? item.path("cells").toString() : item.path("text").asText("")).toLowerCase(Locale.ROOT);
                    if (keywords.stream().anyMatch(value::contains)) {
                        String block = formatNoteBlocks(blocks, i, i + 1, preserveStructure);
                        if (block.isBlank()) continue;
                        relevant.append(block).append("\n");
                        matched++;
                    }
                }
                if (!relevant.isEmpty()) return relevant.toString().strip();
            }
        }
        return formatNoteBlocks(blocks, 0, blocks.size(), preserveStructure);
    }

    private int matchingHeading(JsonNode blocks, String query) {
        int best = -1;
        int length = 0;
        for (int i = 0; i < blocks.size(); i++) {
            JsonNode block = blocks.get(i);
            if (!"HEADING".equals(block.path("type").asText())) continue;
            String title = block.path("text").asText("").strip().toLowerCase(Locale.ROOT);
            if (title.length() < 2 || !query.contains(title)) continue;
            if (title.matches("[a-z0-9 _-]+") &&
                    !Pattern.compile("(?<![a-z0-9])" + Pattern.quote(title) + "(?![a-z0-9])").matcher(query).find()) continue;
            if (title.length() > length) {
                best = i;
                length = title.length();
            } else if (title.length() == length) {
                best = -1;
            }
        }
        return best;
    }

    private String formatNoteBlocks(JsonNode blocks, int start, int end, boolean preserveStructure) {
		StringBuilder text = new StringBuilder();
		//본문·제목·코드와 표의 셀 내용을 글로 뽑는것
		for (int i = start; i < end; i++) {
            JsonNode block = blocks.get(i);

			switch (block.path("type").asText()) {

				case "TEXT", "HEADING", "CODE" -> {
                    String kind = block.path("type").asText();
                    String value = block.path("text").asText("");
                    if (value.isBlank()) continue;
                    if (!preserveStructure) {
                        text.append(value.strip()).append("\n");
                        continue;
                    }
                    if ("HEADING".equals(kind)) {
                        text.append("#".repeat(Math.clamp(block.path("level").asInt(1), 1, 5))).append(" ");
                    } else if ("CODE".equals(kind)) {
                        String tick = Character.toString(96);
                        int length = Pattern.compile(tick + "+").matcher(value).results()
                                .mapToInt(match -> match.group().length() + 1).max().orElse(3);
                        String fence = tick.repeat(Math.max(3, length));
                        text.append(fence).append(block.path("language").asText("")).append("\n")
                                .append(value).append("\n").append(fence).append("\n");
                        continue;
                    } else if (block.path("listNumber").isIntegralNumber()) {
                        text.append(block.path("listNumber").asInt()).append(". ");
                    }
                    text.append(boldMarkdown(block, value).strip().replaceFirst("^• ", "- ")).append("\n");
                }
				case "TABLE" -> {
                    boolean first = true;
					for (JsonNode row : block.path("cells")) {
						StringBuilder line = new StringBuilder();
						for (JsonNode cell : row) {
							if(!line.isEmpty()) line.append(" | ");
							line.append(cell.asText("").strip().replaceAll("\\R", " ").replace("|", "\\|"));
						}
						text.append(line).append('\n');
                        if (preserveStructure && first && row.size() > 1) {
                            text.append(String.join(" | ", Collections.nCopies(row.size(), "---"))).append('\n');
                        }
                        first = false;
					}
				}
				default -> { }
			}
		}

		return text.toString().strip();
	}
    // 굵게 지정한 범위만 Markdown 강조로 전달한다.
    private String boldMarkdown(JsonNode block, String text) {
        JsonNode ranges = block.path("formats");
        if (!ranges.isArray()) return block.path("format").path("bold").asBoolean(false) ? "**" + text + "**" : text;
        StringBuilder result = new StringBuilder();
        int position = 0;
        for (JsonNode range : ranges) {
            int start = range.path("start").asInt(-1), end = range.path("end").asInt(-1);
            if (!range.path("bold").asBoolean(false) || start < position || end <= start || end > text.length()) continue;
            result.append(text, position, start).append("**").append(text, start, end).append("**");
            position = end;
        }
        return result.append(text.substring(position)).toString();
    }
}
