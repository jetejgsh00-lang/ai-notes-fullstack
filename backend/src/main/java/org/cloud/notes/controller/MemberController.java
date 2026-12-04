package org.cloud.notes.controller;

import java.security.Principal;

import org.cloud.notes.dto.RegisterRequestDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.MemberService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class MemberController {

	private final MemberService memberService;
	private final UserMapper userMapper;
	
	@PostMapping("/join")
	@ResponseStatus(HttpStatus.CREATED)
	public void register(@RequestBody RegisterRequestDto request) {
		try {
			memberService.register(
					request.loginId(),
					request.email(),
					request.password(),
					request.nickname()
					);
		} catch (DuplicateKeyException exception) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 사용 중인 아이디 또는 이메일입니다.");
		}
	}

    @GetMapping("/csrf")
    public ResponseEntity<CsrfResponse> csrf(CsrfToken token) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new CsrfResponse(token.getHeaderName(), token.getToken()));
    }

    @GetMapping("/me")
    public ResponseEntity<MemberResponse> currentMember(Principal principal) {
        UserDto user = userMapper.selectByLoginId(principal.getName());
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new MemberResponse(user.getId(), user.getLoginId(), user.getNickname()));
    }

    public record CsrfResponse(String headerName, String token) {}

    public record MemberResponse(Long id, String loginId, String nickname) {}
}
