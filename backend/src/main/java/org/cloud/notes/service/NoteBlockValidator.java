package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.NoteBlockDto;

// 여러 블록을 한 번에 검사하기 위한 인터페이스다.
public interface NoteBlockValidator {

	void validate(List<NoteBlockDto> blocks);
}
