package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

// 최근 검색어를 회원별로 정렬할 수 있도록 검색 시각을 함께 담는다.
@Getter
@Setter
public class SearchHistoryDto {

	private Long id;
    private Long userId;
    private String keyword;
    private LocalDateTime createdAt;
	
}
