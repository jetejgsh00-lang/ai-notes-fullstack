package org.cloud.notes.controller;

import java.security.Principal;

import org.cloud.notes.dto.AiKeyRequestDto;
import org.cloud.notes.dto.AiKeyStatusDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.AiKeyService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

// 로그인한 회원의 API 키를 공급자별로 등록·교체·삭제한다.
@RestController
@RequestMapping("/api/ai-keys/{provider}")
@RequiredArgsConstructor
public class AiKeyController {

	private final AiKeyService aiKeyService;
	private final UserMapper userMapper;

	@GetMapping // 키 값은 노출하지 않고 등록 여부만 반환한다.
	public AiKeyStatusDto getStatus(@PathVariable("provider") String provider, Principal principal) {
		return aiKeyService.getStatus(currentUserId(principal), provider);
	}

	@PutMapping // 처음이면 등록하고 이미 있으면 교체한다.
	public ResponseEntity<Void> saveKey(
			@PathVariable("provider") String provider, @Valid @RequestBody AiKeyRequestDto request, Principal principal
			) {
		aiKeyService.saveKey(currentUserId(principal), provider, request.getApiKey());
		return ResponseEntity.noContent().build();
	}

	@DeleteMapping // 선택한 공급자의 키만 삭제한다.
	public ResponseEntity<Void> deleteKey(@PathVariable("provider") String provider, Principal principal) {
		aiKeyService.deleteKey(currentUserId(principal), provider);
		return ResponseEntity.noContent().build();
	}


	private Long currentUserId(Principal principal) {
		if (principal == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}

		UserDto user = userMapper.selectByLoginId(principal.getName());
		if (user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}
		return user.getId();
	}
}
