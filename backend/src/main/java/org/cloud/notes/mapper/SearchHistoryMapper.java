package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.SearchHistoryDto;

// 회원별 검색 기록을 관리하고 보관 기간이 지난 기록을 일괄 삭제한다.
public interface SearchHistoryMapper {

	List<SearchHistoryDto> selectRecentSearchHistory(@Param("userId") Long userId);
	int insertSearchHistory(@Param("userId") Long userId, @Param("keyword") String keyword);
	int deleteSearchHistory(@Param("userId") Long userId, @Param("id") Long id);
	int deleteExpiredSearchHistory();
}
