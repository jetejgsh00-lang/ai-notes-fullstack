package org.cloud.notes.controller;

import org.cloud.notes.dto.AiContextScope;
import java.util.Map;

import org.cloud.notes.service.AiService;
import org.cloud.notes.dto.ImageGenerateRequestDto;
import org.cloud.notes.service.ImageStorageService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLConnection;
import java.util.UUID;
import java.security.Principal;
import org.cloud.notes.service.AiUsageService;
import org.cloud.notes.service.AiUsageReport;
import java.util.List;

import org.cloud.notes.dto.NoteCategoryDto;
import org.cloud.notes.dto.NoteCreateRequestDto;
import org.cloud.notes.dto.NoteDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.dto.WidgetSummaryDto;
import org.cloud.notes.dto.WidgetSummaryMode;
import org.cloud.notes.dto.SummaryBenchmarkDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.mapper.ChatRoomMapper;
import org.cloud.notes.dto.AiPromptHistoryDto;
import org.cloud.notes.service.NoteService;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/notes")
// 개인 노트, 이미지, 카테고리, 휴지통과 AI 요청을 연결한다.
public class NoteController {
    private final AiUsageService aiUsageService;

    // 조회 대상은 세션으로 결정한다. 개인 사용량은 브라우저나 중간 캐시에 보관하지 않는다.
    @GetMapping("/ai-usage")
    public ResponseEntity<AiUsageReport> aiUsage(Principal principal,
            @RequestParam(name = "period", defaultValue = "day") String period) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(aiUsageService.report(currentUserId(principal), period));
    }

    // 사용량 화면에 표시할 현재 회원의 모델별 통계를 조회한다.
    @GetMapping("/ai-usage/gemini")
    public List<AiUsageService.ModelUsage> geminiUsage(Principal principal) {
        return aiUsageService.read(currentUserId(principal));
    }

    public record BenchmarkNote(Long id, String title) {}

    @GetMapping("/ai-usage/benchmark-notes")
    public ResponseEntity<List<BenchmarkNote>> benchmarkNotes(Principal principal) {
        var notes = noteService.selectBenchmarkNotes(currentUserId(principal)).stream()
                .map(note -> new BenchmarkNote(note.getId(), note.getTitle())).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(notes);
    }

    public record BenchmarkRequest(@NotBlank String provider, @Positive int copies, @Positive Long noteId) {}

    // 유료 호출은 사용자가 직접 요청할 때만 실행하고 회원 ID는 세션에서 읽는다.
    @PostMapping("/ai-usage/summary-benchmark")
    public ResponseEntity<SummaryBenchmarkDto> compareSummaryTokens(
            @Valid @RequestBody BenchmarkRequest request, Principal principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(aiService.compareSummaryTokens(currentUserId(principal), request.provider(), request.copies(), request.noteId()));
    }


	private final NoteService noteService;
	//노트요약ai
	private final AiService aiService;
	private final UserMapper userMapper;
    private final ChatRoomMapper chatRoomMapper;
	private final ImageStorageService imageStorageService;

	@GetMapping//노트 목록을 반환
	public List<NoteDto> list(Principal principal) {
		return noteService.selectNotesByUserId(currentUserId(principal));
	}
	//-----------------------------------------------------
	  //로그인 한 회원의 카테고리 목록을 조회
    @GetMapping("/categories")
    public List<NoteCategoryDto> listCategories(Principal principal) {
		return noteService.listCategories(currentUserId(principal));
	}

    @PostMapping("/categories")
    public ResponseEntity<Long> createCategory(@RequestBody CategoryNameRequest request, Principal principal) {
		Long categoryId = noteService.createCategory(currentUserId(principal), request.name());
		return ResponseEntity.status(HttpStatus.CREATED).body(categoryId);
	}
    //카테고리의 이름변경
    @PatchMapping("/categories/{categoryId}")
    public ResponseEntity<Void> renameCategory(@PathVariable("categoryId")Long categoryId, @RequestBody CategoryNameRequest request, Principal principal) {
		if (!noteService.renameCategory(categoryId, currentUserId(principal), request.name())) {
			return ResponseEntity.notFound().build();
		}

		return ResponseEntity.noContent().build();
	}
    //카테고리를 삭제하면 연결자료는 미분류
    @DeleteMapping("/categories/{categoryId}")
    public ResponseEntity<Void> deleteCategory(@PathVariable("categoryId")Long categoryId, Principal principal) {
		if (!noteService.deleteCategory(categoryId, currentUserId(principal))) {
			return ResponseEntity.notFound().build();
		}
		return ResponseEntity.noContent().build();
	}
    // 최상위 자료의 카테고리를 변경한다.
    @PatchMapping("/{id}/category")
    public ResponseEntity<Void> changeNoteCategory(@PathVariable("id")Long id, @RequestBody NoteCategoryRequest request, Principal principal) {
		if (!noteService.changeNoteCategory(id, currentUserId(principal), request.categoryId())) {
			return ResponseEntity.notFound().build();//404
		}
		return ResponseEntity.noContent().build();//204
	}
    //하위 페이지를 내자료의 카테고리로 옮김
    @PatchMapping("/{id}/move-to-category")
    public ResponseEntity<Void> moveChildNoteToCategory(
            @PathVariable("id") Long noteId,
            @RequestBody NoteCategoryRequest request,
            Principal principal) {
		noteService.moveChildNoteToCategory(noteId, currentUserId(principal), request.categoryId());
		return ResponseEntity.noContent().build();
	}



    //블록 이동 API연결
    @PostMapping("/{id}/blocks/move")
    public ResponseEntity<Void> moveBlock(@PathVariable("id") Long sourceNoteId, @Valid @RequestBody MoveBlockRequest request, Principal principal) {
		noteService.moveBlock(currentUserId(principal), sourceNoteId, request.targetNoteId(), request.blockId(), request.targetBlockId(), request.position());
	return ResponseEntity.noContent().build();
    }

	//-----------------------------------------------------

	@GetMapping("/{id}")// 현재 회원이 소유한 노트의 상세 내용을 조회한다.
	public NoteDto detail(@PathVariable("id") Long id, Principal principal) {
		NoteDto note = noteService.selectNoteById(id,currentUserId(principal));

		if(note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		return note;
	}



    // 상위 페이지를 지정한 경우 그 아래에 새 노트를 만든다.
    @PostMapping
    public ResponseEntity<Void> create(@Valid @RequestBody NoteCreateRequestDto request,
            Principal principal) {
        Long id = noteService.createNote(currentUserId(principal), request.parentNoteId(),
                request.title(), request.content());

        if (id == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "상위 노트를 찾을 수 없습니다.");
        }

        return ResponseEntity.created(URI.create("/api/notes/" + id)).build();
    }

    //이미지
    @PostMapping(path = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, String> uploadImage(@PathVariable("id") Long id, @RequestParam("image") MultipartFile image, Principal principal) {
		Long userId = currentUserId(principal);

		if (noteService.selectNoteById(id, userId) == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		String src = imageStorageService.save(userId, id, image);
		return Map.of("src", src);
	}

    // 휴지통 미리보기를 포함해 현재 회원이 볼 수 있는 자료의 이미지만 반환한다.
    @GetMapping("/{id}/images/{imageId}")
    public ResponseEntity<Resource> readImage(@PathVariable("id") Long id,
            @PathVariable("imageId") UUID imageId, Principal principal) throws IOException {
        Long userId = currentUserId(principal);
        if (noteService.selectNoteById(id, userId) == null && noteService.getTrashDetail(userId, id) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        Resource image = imageStorageService.load(userId, id, imageId);
        String contentType;
        try (var input = new BufferedInputStream(image.getInputStream())) {
            contentType = URLConnection.guessContentTypeFromStream(input);
        }
        if (!"image/jpeg".equals(contentType) && !"image/png".equals(contentType)
                && !"image/gif".equals(contentType)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        }

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(contentType))
                .body(image);
    }

    // 편집기에서 보낸 제목과 본문을 현재 회원의 노트에 반영한다.
    @PatchMapping("/{id}")
    public ResponseEntity<Void> update(@PathVariable("id") Long id,
            @Valid @RequestBody NoteUpdateRequest request, Principal principal) {
        String title = request.title();
        String content = request.content();
        if ((title == null && content == null) || (title != null && title.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "수정할 제목이나 본문을 확인해 주세요.");
        }

        if (!noteService.updateNote(id, currentUserId(principal), title, content)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }

    // 삭제한 노트는 휴지통에서 복원할 수 있도록 남겨 둔다.
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") Long id, Principal principal) {
        if (!noteService.deleteNote(id, currentUserId(principal))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }



    public record NoteUpdateRequest(@Size(max = 200) String title, String content) {}

	private Long currentUserId(Principal principal) {
		UserDto user = userMapper.selectByLoginId(principal.getName());

		if(user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}

		return user.getId();
	}



	@GetMapping("/trash")
	public List<NoteDto> listTrashedNotes(Principal principal) {
		return noteService.listTrashedNotes(currentUserId(principal));
	}//휴지통목록 조회

	@PatchMapping("/trash/{id}/restore")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void restoreNote(@PathVariable("id") Long id, Principal principal) {
		if (!noteService.restoreNote(id, currentUserId(principal))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
	}//노트복원

	@DeleteMapping("/trash/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void permanentlyDeleteNote(@PathVariable("id") Long id, Principal principal) {
		if (!noteService.permanentlyDeleteNote(id, currentUserId(principal))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
	}//노트 삭제

	@DeleteMapping("/trash")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void emptyTrash(Principal principal) {
		noteService.emptyTrash(currentUserId(principal));
	}//id를 통해 해당 사용자의 휴지통 전체비움

	//휴지통상세조회
	@GetMapping("/trash/{id}")
	public NoteDto getTrashDetail(@PathVariable("id") Long id, Principal principal) {
		NoteDto note = noteService.getTrashDetail(currentUserId(principal), id);

		if (note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}

		return note;
	}


    // 현재 회원의 즐겨찾기 목록을 조회한다.
    @GetMapping("/favorites")
    public List<NoteDto> listFavorites(Principal principal) {
        return noteService.listFavorites(currentUserId(principal));
    }

    @PutMapping("/{id}/favorite")
    public ResponseEntity<Void> addFavorite(@PathVariable("id") Long id, Principal principal) {
        if (!noteService.addFavorite(id, currentUserId(principal))) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}/favorite")
    public ResponseEntity<Void> removeFavorite(@PathVariable("id") Long id, Principal principal) {
        noteService.removeFavorite(id, currentUserId(principal));
        return ResponseEntity.noContent().build();
    }

    // Gemini를 다시 호출하지 않고 현재 회원의 저장된 질문과 답변을 읽는다.
    @GetMapping("/{id}/ai-prompt-history")
    public ResponseEntity<AiPromptHistoryPage> promptHistory(
            @PathVariable("id") Long noteId,
            @RequestParam(name = "beforeId", required = false) Long beforeId,
            Principal principal) {
        Long userId = currentUserId(principal);
        if (noteService.selectNoteById(noteId, userId) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "자료를 찾을 수 없습니다.");
        }
        int pageSize = 12;
        List<AiPromptHistoryDto> rows = chatRoomMapper.selectPromptHistory(userId, noteId, beforeId, pageSize + 1);
        boolean hasMore = rows.size() > pageSize;
        List<AiPromptHistoryDto> items = hasMore ? rows.subList(0, pageSize) : rows;
        Long nextBeforeId = hasMore ? items.getLast().id() : null;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new AiPromptHistoryPage(items, nextBeforeId));
    }

    public record AiPromptHistoryPage(List<AiPromptHistoryDto> items, Long nextBeforeId) {}

    // 요청한 작업과 본문 범위, AI 공급자를 서비스에 전달한다.
    @PostMapping("/{id}/ai-summary")
    public AiSummaryResponse summarizeNote(
            @PathVariable("id") Long noteId,
            @Valid @RequestBody(required = false) AiSummaryRequest request,
            Principal principal) {

        String prompt = request == null ? null : request.prompt();
        String previousAnswer = request == null ? null : request.previousAnswer();
        String summary = aiService.summarizeNote(
                currentUserId(principal), noteId, prompt, previousAnswer,
                request == null ? null : request.selectedText(),
                request == null ? null : request.task(),
                request == null ? null : request.scope(),
                request == null ? null : request.provider()
        );
		return new AiSummaryResponse(summary);
	}
    // 위젯 메모와 캡처를 multipart 요청으로 받아 AI 정리를 요청한다.
    @PostMapping(value = "/widget-summary", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public WidgetSummaryDto summarizeWidgetDraft(
            @RequestParam(value = "text", defaultValue = "") String text,
            @RequestParam(value = "images", required = false) List<MultipartFile> images,
            @RequestParam(value = "useBoth", defaultValue = "false") boolean useBoth,
            @RequestParam(value = "prompt", defaultValue = "") String prompt,
            @RequestParam(value = "captureFocus", defaultValue = "") String captureFocus,
            @RequestParam(value = "mode", defaultValue = "standard") String mode,
            Principal principal
            ) {

        // 업데이트 전 화면은 mode를 생략하므로 표준으로 받는다.
        WidgetSummaryMode summaryMode = switch (mode) {
            case "economy" -> WidgetSummaryMode.ECONOMY;
            case "standard" -> WidgetSummaryMode.STANDARD;
            case "detail" -> WidgetSummaryMode.DETAIL;
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 정리 모드입니다.");
        };
        return aiService.summarizeWidgetDraft(
                currentUserId(principal),
                text,
                images == null ? List.of() : images,
                useBoth,
                prompt,
                captureFocus,
                summaryMode
                );

	}


    // 미리보기만 반환하고 본문에는 사용자가 넣기를 선택할 때 저장한다.
    @PostMapping("/{id}/ai-image")
    public ResponseEntity<AiService.AiPageImage> generateImage(
            @PathVariable("id") @Positive Long noteId,
            @Valid @RequestBody ImageGenerateRequestDto request, Principal principal) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(aiService.generateImage(currentUserId(principal), noteId, request));
    }

    // 제안과 실제 저장을 분리해 사용자가 대상 페이지를 확인할 수 있게 한다.
    @PostMapping("/{id}/ai-page-draft")
    public AiService.AiPageProposal proposeAiPage(
            @PathVariable("id") Long noteId, @Valid @RequestBody AiPagePrompt request,
            Principal principal) {
        return aiService.proposePage(currentUserId(principal), noteId, request.prompt(), request.selectedText(), request.scope());
    }

    // 생성 이미지가 없는 초안은 제목과 본문을 JSON으로 받는다.
    @PostMapping(value = "/{id}/ai-page", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> saveAiPage(
            @PathVariable("id") Long parentId, @Valid @RequestBody AiPageSave request,
            Principal principal) {
        return Map.of("pageId", aiService.saveProposedPage(
                currentUserId(principal), parentId, request.title().strip(), request.content(), null));
    }

    // 생성 이미지가 있는 초안은 본문 JSON과 이미지 파일을 함께 받는다.
    @PostMapping(value = "/{id}/ai-page", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Long> saveAiPageWithImage(
            @PathVariable("id") Long parentId, @Valid @RequestPart("draft") AiPageSave request,
            @RequestPart("image") MultipartFile image, Principal principal) {
        return Map.of("pageId", aiService.saveProposedPage(
                currentUserId(principal), parentId, request.title().strip(), request.content(), image));
    }

    public record AiPagePrompt(@NotBlank @Size(max = 1000) String prompt,
            @Size(max = 12000) String selectedText, @Valid AiContextScope scope) {}

    public record AiPageSave(@NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 120000) String content) {}

    public record CategoryNameRequest(String name) {}

    public record NoteCategoryRequest(Long categoryId) {}

    public record MoveBlockRequest(//어떤자료의 어떤블록을 옮길건지
            @NotNull @Positive Long targetNoteId,
            @NotBlank String blockId,
            String targetBlockId,
            @NotBlank String position
        ) {}
    //ai
    public record AiSummaryRequest(
            @Size(max = 1000) String prompt,
            @Size(max = 12000) String previousAnswer,
            @Size(max = 12000) String selectedText,
            @Size(max = 12) String task,
            @Valid AiContextScope scope,
            @Size(max = 12) String provider
    ) {}

    public record AiSummaryResponse(String summary) {}
}
