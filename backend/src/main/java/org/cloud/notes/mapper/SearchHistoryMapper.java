package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.SearchHistoryDto;

public interface SearchHistoryMapper {

	List<SearchHistoryDto> selectRecentSearchHistory(@Param("userId") Long userId);
	int insertSearchHistory(@Param("userId") Long userId, @Param("keyword") String keyword);
	int deleteSearchHistory(@Param("userId") Long userId, @Param("id") Long id);
	int deleteExpiredSearchHistory();
}
