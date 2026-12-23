package org.cloud.notes.controller;

import java.nio.charset.StandardCharsets;
import java.security.Principal;

import org.cloud.notes.dto.RegisterRequestDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.MemberService;
import org.cloud.notes.service.WidgetAccountLinkService;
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

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
// 회원가입과 로그인 회원 조회 요청을 처리한다.
public class MemberController {

	private final MemberService memberService;
	private final UserMapper userMapper;
	private final WidgetAccountLinkService widgetAccountLinkService;
	
	@PostMapping("/join")
	@ResponseStatus(HttpStatus.CREATED)
	public void register(@Valid @RequestBody RegisterRequestDto request) {
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.");
        }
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
    // 브라우저가 변경 요청에 사용할 CSRF 헤더 이름과 토큰을 전달한다.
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

    @PostMapping("/widget-link")
    public ResponseEntity<WidgetLinkResponse> issueWidgetLink(Principal principal) {
		//로그인 세션의 회원 정보로 전환 코드를 발급
        UserDto user = userMapper.selectByLoginId(principal.getName());
        if (user == null) {
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
		}

        String code = widgetAccountLinkService.issue(user.getId());
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new WidgetLinkResponse(code));
	}
    //위젯이 일회용 코드를 제출하고 서버가 확인된 회원 번호를 돌려주는 API
    @PostMapping("/widget-link/redeem")
    public ResponseEntity<WidgetAccountResponse> redeemWidgetLink(
            @RequestBody WidgetLinkRequest request) {
		//일회용 코드를 소비하고 발급 당시의 회원 번호를 반환
        Long userId = widgetAccountLinkService.redeem(request.code());

        if (userId == null) {
			return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
		}

        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(new WidgetAccountResponse(userId));
	}

    public record WidgetLinkRequest(String code) {}

    public record WidgetAccountResponse(Long userId) {}

    public record WidgetLinkResponse(String code) {}

    public record CsrfResponse(String headerName, String token) {}

    public record MemberResponse(Long id, String loginId, String nickname) {}
}
