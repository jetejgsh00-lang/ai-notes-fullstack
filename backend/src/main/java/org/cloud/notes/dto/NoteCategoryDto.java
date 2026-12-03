package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Setter
@Getter
public class NoteCategoryDto {

	private Long id;				//카테고리 번호
	private Long userId;			//카테고리 소유 회원
	private String name;			// 카테고리이름
	private LocalDateTime createAt;	// 생성시각
}
