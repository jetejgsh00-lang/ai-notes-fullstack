package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteDto;

public interface NoteService {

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
}
