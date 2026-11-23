package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteBlockDto;

public interface NoteBlockValidator {

	void validate(List<NoteBlockDto> blocks);//블록 정보를 담은 배열추가
}
