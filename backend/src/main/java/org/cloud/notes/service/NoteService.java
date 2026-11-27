package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteDto;

public interface NoteService {

    List<NoteDto> selectNotesByUserId(Long userId);

    NoteDto selectNoteById(Long id, Long userId);

    Long createNote(Long userId, Long parentNoteId, String title, String content);

    boolean updateNote(Long id, Long userId, String title, String content);

    boolean deleteNote(Long id, Long userId);
    
    //휴지통
    
    List<NoteDto> listTrashedNotes(Long userId);
    
    boolean restoreNote(Long id, Long userId);
    
    boolean permanentlyDeleteNote(Long id, Long userId);
    
    int emptyTrash(Long userId);
    
    NoteDto getTrashDetail(Long userId, Long id);
}
