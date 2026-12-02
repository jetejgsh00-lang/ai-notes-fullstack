package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteDto;
import org.cloud.notes.mapper.NoteMapper;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class NoteServiceImpl implements NoteService {

    private final NoteMapper noteMapper;

    @Override
    public NoteDto selectNoteById(Long id, Long userId) {
        return noteMapper.selectNoteById(id, userId);
    }

    @Override
    public List<NoteDto> selectNotesByUserId(Long userId) {
        return noteMapper.selectNotesByUserId(userId);
    }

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
    	// TODO Auto-generated method stub
    	return noteMapper.selectTrashedNotes(userId);
    }
    
    @Override
    public boolean restoreNote(Long id, Long userId) {
    	// TODO Auto-generated method stub
    	return noteMapper.restoreNoteById(id, userId) > 0; //boolean이여서
    }
    
    @Override
    public boolean permanentlyDeleteNote(Long id, Long userId) {
    	// TODO Auto-generated method stub
    	return noteMapper.permanentlyDeleteNoteById(id, userId) > 0;
    }
    
    // > 0 는 매퍼가 반환한 처리 행수를 성공으로 바꿈(없다면 false)
    
    
    @Override
    public int emptyTrash(Long userId) {
    	// TODO Auto-generated method stub
    	return noteMapper.emptyTrash(userId);
    }
    
    @Override
    public NoteDto getTrashDetail(Long userId, Long id) {
    	// TODO Auto-generated method stub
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
}
