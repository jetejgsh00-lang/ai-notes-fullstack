package org.cloud.notes.service;

import java.util.List;

import org.cloud.notes.dto.SearchHistoryDto;
import org.cloud.notes.mapper.SearchHistoryMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
// 최근 검색어를 저장하고 회원별 기록을 관리한다.
public class SearchHistoryServiceImpl implements SearchHistoryService{

	private final SearchHistoryMapper searchHistoryMapper;
	
	@Override
		public List<SearchHistoryDto> listRecentSearchHistory(Long userId) {
			return searchHistoryMapper.selectRecentSearchHistory(userId);
		}//id에 맞는 내 검색기록 조회
	
	@Override
	public void saveSearchHistory(Long userId, String keyword) {//검색어 저장(id와 검색키워드)
		if(keyword == null || keyword.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"검색어를 입력해주세요.");
		}//키워드 검색어 구별
		
		String searchTerm = keyword.strip();//검색어 공백제거
		if(searchTerm.codePointCount(0, searchTerm.length()) > 255) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"검색어는 255자까지 입력할수있습니다.");
		}//공백제거해서 DB에 저장
		
		searchHistoryMapper.insertSearchHistory(userId, searchTerm);
	}
	
	@Override
	public void deleteSearchHistory(Long userId, Long id) {
		//사용자 번호와 검색기록번호가 맞는 기록만 삭제
		if (searchHistoryMapper.deleteSearchHistory(userId, id) == 0) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);//없으면 반환
		}
	}
}
