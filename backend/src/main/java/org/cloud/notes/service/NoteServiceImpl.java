package org.cloud.notes.service;

import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.cloud.notes.dto.NoteCategoryDto;
import org.cloud.notes.dto.NoteDto;
import org.cloud.notes.mapper.NoteCategoryMapper;
import org.cloud.notes.mapper.NoteMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
@RequiredArgsConstructor
// 노트 권한과 하위 페이지 관계를 확인하고 변경을 처리한다.
public class NoteServiceImpl implements NoteService {

    private static final Pattern NOTE_IMAGE_PATH = Pattern.compile(
            "/api/notes/([1-9][0-9]{0,18})/images/([0-9a-fA-F-]{36})");

    private final NoteMapper noteMapper;
    private final NoteCategoryMapper noteCategoryMapper;
    private final ObjectMapper objectMapper;
    private final ImageStorageService imageStorageService;

    @Override
    public NoteDto selectNoteById(Long id, Long userId) {
        return noteMapper.selectNoteById(id, userId);
    }

    @Override
    public List<NoteDto> selectBenchmarkNotes(Long userId) {
        return noteMapper.selectBenchmarkNotes(userId);
    }

    @Override
    public List<NoteDto> selectNotesByUserId(Long userId) {
        return noteMapper.selectNotesByUserId(userId);
    }

    // 삽입에 성공하면 DB가 발급한 새 노트 번호를 돌려준다.
    @Override
    public Long createNote(Long userId, Long parentNoteId, String title, String content) {
        NoteDto note = new NoteDto();
        note.setUserId(userId);
        note.setParentNoteId(parentNoteId);
        note.setTitle(title);
        note.setContent(content);

        return noteMapper.insertNote(note) == 0 ? null : note.getId();
    }

    @Override
    public boolean updateNote(Long id, Long userId, String title, String content) {
        NoteDto note = new NoteDto();
        note.setId(id);
        note.setUserId(userId);
        note.setTitle(title);
        note.setContent(content);
        return noteMapper.updateNote(note) > 0;
    }

    @Override
    public boolean deleteNote(Long id, Long userId) {
        return noteMapper.deleteNoteById(id, userId) > 0;
    }
    
    //휴지통

    @Override
    public List<NoteDto> listTrashedNotes(Long userId) {
        // 현재 회원이 휴지통으로 보낸 자료만 조회한다.
    	return noteMapper.selectTrashedNotes(userId);
    }
    
    @Override
    public boolean restoreNote(Long id, Long userId) {
        // 삭제 시각을 지워 노트를 다시 사용할 수 있게 한다.
        return noteMapper.restoreNoteById(id, userId) > 0;
    }
    
    @Override
    public boolean permanentlyDeleteNote(Long id, Long userId) {
        // 휴지통에 있는 본인 자료만 영구 삭제한다.
    	return noteMapper.permanentlyDeleteNoteById(id, userId) > 0;
    }
    
    // > 0 는 매퍼가 반환한 처리 행수를 성공으로 바꿈(없다면 false)
    
    
    @Override
    public int emptyTrash(Long userId) {
        // 휴지통을 비운 뒤 실제로 삭제한 행 수를 반환한다.
    	return noteMapper.emptyTrash(userId);
    }
    
    @Override
    public NoteDto getTrashDetail(Long userId, Long id) {
        // 휴지통에 있는 상위 자료의 하위 페이지도 열 수 있도록 조회한다.
    	return noteMapper.selectTrashDetail(userId, id);
    }

    @Override
    public List<NoteDto> listFavorites(Long userId) {
        return noteMapper.selectFavoriteNotes(userId);
    }

    @Override
    public boolean addFavorite(Long id, Long userId) {
        // 이미 등록된 자료도 성공으로 처리한다.
        return noteMapper.insertFavorite(userId, id) > 0
                || noteMapper.existsActiveFavorite(userId, id);
    }

    @Override
    public void removeFavorite(Long id, Long userId) {
        noteMapper.deleteFavorite(userId, id);
    }


    //카테고리

    @Override
    public List<NoteCategoryDto> listCategories(Long userId) {
        return noteCategoryMapper.selectCategoriesByUserId(userId);
    }


    @Override
    public Long createCategory(Long userId, String name) {
        NoteCategoryDto category = new NoteCategoryDto();
        category.setUserId(userId);
        category.setName(validateCategoryName(name));

        try {
			noteCategoryMapper.insertCategory(category);
		} catch (DuplicateKeyException e) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 같은 이름의 카테고리가 있습니다.");
		}
        return category.getId();
    }


    @Override
    public boolean renameCategory(Long id, Long userId, String name) {
        String validName = validateCategoryName(name);

        try {
			return noteCategoryMapper.updateCategoryName(id, userId, validName) > 0;
		} catch (DuplicateKeyException e) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 같은 이름의 카테고리가 있습니다.");
		}
    }


    @Override
    public boolean deleteCategory(Long id, Long userId) {
        return noteCategoryMapper.deleteCategory(id, userId) > 0;
    }


    //카테고리지정
    @Override
    public boolean changeNoteCategory(Long noteId, Long userId, Long categoryId) {
        return noteMapper.updateNoteCategory(noteId, userId, categoryId) > 0;
    }

    //하위 페이지를 카테고리로 옮김
    @Override
    @Transactional//부모 본문 저장이 실패하면 카테고리 이동도 함께 취소(이동과 수정을 한번에 묶음)
    public void moveChildNoteToCategory(Long noteId, Long userId, Long categoryId) {

        if (categoryId == null) {
			throw new ResponseStatusException(
					HttpStatus.BAD_REQUEST, "옮길 카테고리를 선택해 주세요.");
		}

        NoteDto current = noteMapper.selectNoteById(noteId, userId);
        if (current == null) {
			throw new ResponseStatusException(
					HttpStatus.NOT_FOUND, "옮길 자료를 찾을 수 없습니다.");
		}

        Long parentId = current.getParentNoteId();
        if (parentId == null) {
			throw new ResponseStatusException(
					HttpStatus.CONFLICT, "이미 최상위 자료입니다.");
		}

        //기존 블록 이동과 같은 순서로 두 자료를 잠근다.
        Long firstId = Math.min(noteId, parentId);
        Long secondId = Math.max(noteId, parentId);
        NoteDto first = noteMapper.selectNoteByIdForUpdate(firstId, userId);
        NoteDto second = noteMapper.selectNoteByIdForUpdate(secondId, userId);
        NoteDto child = noteId.equals(firstId) ? first : second;
        NoteDto parent = parentId.equals(firstId) ? first : second;

        if (child == null || parent == null || !parentId.equals(child.getParentNoteId())) {
			throw new ResponseStatusException(
					HttpStatus.CONFLICT, "자료의 위치가 바뀌었습니다. 새로고침 후 다시시도 해주세요.");
		}

        if (noteMapper.moveChildNoteToCategory(noteId, userId, categoryId) != 1) {
			throw new ResponseStatusException(
					HttpStatus.NOT_FOUND, "옮길 카테고리를 찾을수 없습니다.");
		}

        // 부모본문에서 기존 하위 페이지블록을 제거한다.
        ArrayNode blocks = readAppendTarget(parent);
        boolean removed = false;

        for (int index = blocks.size() - 1; index >= 0; index--) {
			var block = blocks.get(index);
			if ("PAGE".equals(block.path("type").asText())
					&& block.path("pageId").asLong() == noteId
					&& !block.path("reference").asBoolean(false)) {
				blocks.remove(index);
				removed = true;
			}
		}

        if (removed) {
			parent.setContent(objectMapper.writeValueAsString(blocks));
			if (noteMapper.updateNote(parent) != 1) {
				throw new ResponseStatusException(
						HttpStatus.CONFLICT, "기존 상위 자료를 저장하지 못했습니다.");
			}
		}
    }


    // 서로 다른 노트의 블록 이동은 두 본문을 함께 저장해야 완료된다.
    @Override
    @Transactional
    public void moveBlock(Long userId, Long sourceNoteId, Long targetNoteId, String blockId, String targetBlockId,
            String position) {

        if (sourceNoteId.equals(targetNoteId)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "서로 다른 자료를 선택해주세요.");
		}

        long firstId = Math.min(sourceNoteId, targetNoteId);
        long secondId = Math.max(sourceNoteId, targetNoteId);

        NoteDto first = noteMapper.selectNoteByIdForUpdate(firstId, userId);
        NoteDto second = noteMapper.selectNoteByIdForUpdate(secondId, userId);

        if (first == null || second == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "이동에 필요한 자료를 찾을 수 없습니다.");
		}

        NoteDto source = firstId == sourceNoteId ? first : second;//A->B
        NoteDto target = firstId == sourceNoteId ? second : first;//B->A

        ArrayNode sourceBlocks = readMoveBlocks(source.getContent());
        boolean append = "end".equals(position);
        if (!append && (targetBlockId == null || targetBlockId.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "대상 블록을 선택해주세요.");
        }
        ArrayNode targetBlocks = append ? readAppendTarget(target) : readMoveBlocks(target.getContent());

        //원본에서 옮길 블록을 찾고, 대상에서 놓을 기준블록을 찾음
        int sourceIndex = findBlockIndex(sourceBlocks, blockId);
        int targetIndex = append ? -1 : findBlockIndex(targetBlocks, targetBlockId);

        if (sourceIndex == -1 || (!append && targetIndex == -1)) {//
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "이동할 블록이나 대상 블록을 찾을수없습니다.");
		}
        //찾은 블록이 이동할수있는 종류인지 확인(대상 자료에 놓을 블록을 만듬)

        if (!(sourceBlocks.get(sourceIndex) instanceof ObjectNode sourceBlock)) {//ObjectNode 객체를 하나읽고수정
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "블록 형식이 올바르지 않습니다.");
		}

        String type = sourceBlock.path("type").asText();
        if (!Set.of("TEXT", "HEADING", "TABLE", "CODE", "IMAGE", "DIVIDER", "SITE_LINK", "FILE").contains(type)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이 종류의 블록은 아직 이동할 수 없습니다.");
		}

        ObjectNode movedBlock = sourceBlock.deepCopy();
        movedBlock.put("id", UUID.randomUUID().toString());//안겹치게 UUID
        movedBlock.remove("rowId");


        //대상 배열에 블록 넣음(블록 사이에 넣기)
        int rowStart = targetIndex;
        int rowEnd = targetIndex;
        String rowId = append ? "" : targetBlocks.get(targetIndex).path("rowId").asText("");

        if (!rowId.isBlank()) {
			if (targetIndex > 0 && rowId.equals(targetBlocks.get(targetIndex - 1).path("rowId").asText(""))) {
				rowStart--;
			}

			if (targetIndex + 1 < targetBlocks.size() && rowId.equals(targetBlocks.get(targetIndex + 1).path("rowId").asText(""))) {
				rowEnd++;
			}
		}

        int insertIndex = switch (position) {
            case "end" -> targetBlocks.size();
            case "before" -> rowStart;

            case "after" -> rowEnd + 1;

            case "left", "right" -> {
                if (!(targetBlocks.get(targetIndex) instanceof ObjectNode targetBlock)) {
					throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "대상 블록 형식이 올바르지않습니다.");
				}
                //대상블록과 기존의 블록을 독립된 줄로만듬
                if (rowStart < targetIndex && targetBlocks.get(rowStart) instanceof ObjectNode previousBlock) {
					previousBlock.remove("rowId");
				}

                if (rowEnd > targetIndex && targetBlocks.get(rowEnd) instanceof ObjectNode nextBlock) {
                    nextBlock.remove("rowId");
				}

                String newRowId = UUID.randomUUID().toString();
                targetBlock.put("rowId", newRowId);
                movedBlock.put("rowId", newRowId);

                yield "left".equals(position) ? targetIndex : targetIndex + 1;//블록 삽입위치반환
                //yield 는 switch 블록의 결과를 insertIndex에 넘겨주는 역할
            }

            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"지원하지 않는 블록 배치 방향입니다.");
         };

        if ("IMAGE".equals(type)) {
            copyMovedImage(userId, targetNoteId, movedBlock);
        }
         targetBlocks.insert(insertIndex, movedBlock);


         //원본 배열에서 옮긴 블록을 제거
         String sourceRowId = sourceBlock.path("rowId").asText("");
         sourceBlocks.remove(sourceIndex);
  //sourceBlocks.remove(sourceIndex)로 원본에서 해당 블록을 빼. 옮긴 블록 옆에 다른 블록이 있었다면,
  //남은 블록의 rowId도 지워서 독립된 줄로 돌려놔
         if (!sourceRowId.isBlank()) {
			for (var block : sourceBlocks) {
				if (block instanceof ObjectNode remainingBlock && sourceRowId.equals(remainingBlock.path("rowId").asText(""))) {
					remainingBlock.remove("rowId");
				}
			}
		}

         //두 자료의 본문을 DB에 저장
         source.setUserId(userId);
         source.setContent(objectMapper.writeValueAsString(sourceBlocks));

         target.setUserId(userId);
         target.setContent(objectMapper.writeValueAsString(targetBlocks));

         if (noteMapper.updateNote(source) != 1 || noteMapper.updateNote(target) != 1) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "블록 이동을 저장하지 못했습니다.");
		}
    }



    // 카테고리를 만들거나 이름을 바꿀 때 같은 이름 규칙을 적용한다.
    private String validateCategoryName(String name) {
		if (name == null || name.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "카테고리 이름을 입력해주세요.");
		}

		String trimmed = name.strip();
		if (trimmed.codePointCount(0, trimmed.length()) > 80) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "카테고리 이름은 80자 까지 입력할수있습니다.");
		}

		return trimmed;
	}
    //원본에서 옮길 블록을 찾고, 대상에서 놓을 기준 블록찾음
    private void copyMovedImage(Long userId, Long targetNoteId, ObjectNode movedBlock) {
        var match = NOTE_IMAGE_PATH.matcher(movedBlock.path("src").asText(""));
        if (!match.matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "저장된 노트 이미지 주소가 올바르지 않습니다.");
        }

        long imageNoteId;
        UUID imageId;
        try {
            imageNoteId = Long.parseLong(match.group(1));
            imageId = UUID.fromString(match.group(2));
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "저장된 노트 이미지 주소가 올바르지 않습니다.", exception);
        }

        if (noteMapper.selectNoteById(imageNoteId, userId) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "사진이 저장된 자료를 찾을 수 없습니다.");
        }
        movedBlock.put("src", imageStorageService.copyToNote(userId, imageNoteId, imageId, targetNoteId));
    }

    private int findBlockIndex(ArrayNode blocks, String blockId) {
        for (int index = 0; index < blocks.size(); index++) {
			var id = blocks.get(index).path("id");
			if (id.isTextual() && id.asText().equals(blockId)) {
				return index;
			}
		}
        return -1;//못찾을 때 배열에 없는 값으로 반환
    }


    private ArrayNode readAppendTarget(NoteDto target) {
        String content = target.getContent();
        if (content == null || content.isEmpty()) return objectMapper.createArrayNode();

        try {
            return readMoveBlocks(content);
        } catch (ResponseStatusException ignored) {
            // 예전에 일반 텍스트로 저장된 본문도 첫 블록으로 보존한다.
            return objectMapper.createArrayNode().add(objectMapper.createObjectNode()
                    .put("id", target.getId() + "-body")
                    .put("type", "TEXT")
                    .put("text", content));
        }
    }

    //원본, 대상자료 블록을 읽음
    private ArrayNode readMoveBlocks(String content) {
        if (content != null && !content.isBlank()) {
			try {//instanceof 객체가 특정타입인지 확인
				if (objectMapper.readTree(content) instanceof ArrayNode blocks) {
					return blocks;
				}
			} catch (JacksonException e) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "자료 본문의 JSON을 읽을 수 없습니다.",e);
			}
		}

        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "자료 본문이 블록 베열 형식이어야 합니다.");
    }

}
