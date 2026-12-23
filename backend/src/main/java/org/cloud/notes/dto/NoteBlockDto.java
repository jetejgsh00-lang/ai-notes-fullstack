package org.cloud.notes.dto;

import lombok.Getter;
import lombok.Setter;

// 블록을 구분하는 ID와 종류, 텍스트를 묶는다.
@Getter
@Setter
public class NoteBlockDto {
	private String id;
	private String type;
	private String text;
	
}
