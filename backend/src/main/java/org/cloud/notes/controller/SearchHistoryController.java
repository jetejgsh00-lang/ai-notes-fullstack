package org.cloud.notes.controller;

import java.security.Principal;
import java.util.List;

import org.cloud.notes.dto.SearchHistoryDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.SearchHistoryService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/search-history")
// 회원별 최근 검색어를 조회·기록·삭제한다.
public class SearchHistoryController {
	
	private final SearchHistoryService searchHistoryService;
	private final UserMapper userMapper;
	
	@GetMapping
	public List<SearchHistoryDto> list(Principal principal) {
		return searchHistoryService.listRecentSearchHistory(currentUserId(principal));
	}//검색 처리조회
	
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)//CREATED(성공201)
	public void save(@RequestBody SearchHistoryRequest request, Principal principal) {
		searchHistoryService.saveSearchHistory(currentUserId(principal), request.keyword());
	}//search-history 경로에서 저장할 값을 받음 //request.keyword()로 레코드에서 꺼내씀
	
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)//NO_CONTENT(성공 204)//웹페이지에서 헤더에띄움
	public void delete(@PathVariable("id") Long id, Principal principal) {
		searchHistoryService.deleteSearchHistory(currentUserId(principal), id);
	}//내기록 한건 삭제
	
	private Long currentUserId(Principal principal) {//currentUserId 로그인한 회원번호 찾음
		UserDto user = userMapper.selectByLoginId(principal.getName());
		
		if (user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}
		
		return user.getId();
	}

	private record SearchHistoryRequest(String keyword) {}
	//리액터에서 {저장값}을 보내면 스프링이 RequestBody로 recode에 담음
	//request.keyword()로 꺼내서사용
}
