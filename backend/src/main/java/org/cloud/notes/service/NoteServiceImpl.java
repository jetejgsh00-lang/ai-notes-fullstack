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
}
