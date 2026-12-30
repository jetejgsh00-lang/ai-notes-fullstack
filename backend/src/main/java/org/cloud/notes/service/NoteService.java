package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteCategoryDto;
import org.cloud.notes.dto.NoteDto;

public interface NoteService {

    List<NoteDto> selectBenchmarkNotes(Long userId);
    List<NoteDto> selectNotesByUserId(Long userId);
  //사용자 노트 목록 조회
    NoteDto selectNoteById(Long id, Long userId);
  //사용자의 노트중 id가 일치하는것을 조회
    Long createNote(Long userId, Long parentNoteId, String title, String content);
  //사용자id,상위 노트id,제목,내용 으로 새 노트를 만듬
    boolean updateNote(Long id, Long userId, String title, String content);
  //사용자의 노트 제목과 내용 수정
    boolean deleteNote(Long id, Long userId);
    //노트 삭제
    



    //휴지통
    
    List<NoteDto> listTrashedNotes(Long userId);
    
    boolean restoreNote(Long id, Long userId);
    
    boolean permanentlyDeleteNote(Long id, Long userId);
    
    int emptyTrash(Long userId);
    
    NoteDto getTrashDetail(Long userId, Long id);

    List<NoteDto> listFavorites(Long userId);

    boolean addFavorite(Long id, Long userId);

    void removeFavorite(Long id, Long userId);





    // 내 카테고리 목록을 조회한다.
    List<NoteCategoryDto> listCategories(Long userId);

    // 카테고리를 만들고 새 번호를 반환한다.
    Long createCategory(Long userId, String name);

    // 내 카테고리의 이름을 변경하거나 삭제한다.
    boolean renameCategory(Long id, Long userId, String name);
    boolean deleteCategory(Long id, Long userId);

    // 최상위 자료의 카테고리를 변경한다. null이면 미분류다.
    boolean changeNoteCategory(Long noteId, Long userId, Long categoryId);

    //하위 페이지를 최상위 자료로 옮기고 카테고리를 저장한다.
    void moveChildNoteToCategory(Long noteId, Long userId, Long categoryId );

    //페이지끼리 블록이동
    void moveBlock(Long userId, Long sourceNoteId,
            Long targetNoteId, String blockId, String targetBlockId, String position );
}
