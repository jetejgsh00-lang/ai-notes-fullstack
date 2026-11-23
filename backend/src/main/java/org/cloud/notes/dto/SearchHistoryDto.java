package org.cloud.notes.dto;

import java.time.LocalDateTime;

import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SearchHistoryDto {

	private Long id;
    private Long userId;
    private String keyword;
    private LocalDateTime createdAt;
	
}
