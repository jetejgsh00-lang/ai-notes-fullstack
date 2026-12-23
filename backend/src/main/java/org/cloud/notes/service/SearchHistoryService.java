package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.SearchHistoryDto;

// 로그인한 회원의 최근 검색어를 조회·저장·삭제한다.
public interface SearchHistoryService {

	List<SearchHistoryDto> listRecentSearchHistory(Long userId);
	
	void saveSearchHistory(Long userId, String keyword);
	
	void deleteSearchHistory(Long userId, Long id);
}
