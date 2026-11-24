package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.SearchHistoryDto;

public interface SearchHistoryService {

	List<SearchHistoryDto> listRecentSearchHistory(Long userId);
	
	void saveSearchHistory(Long userId, String keyword);
	
	void deleteSearchHistory(Long userId, Long id);
}
