package org.cloud.notes.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// 회원가입 전에 아이디 길이와 이메일 형식, 비밀번호 길이를 검사한다.
public record RegisterRequestDto(
        @NotBlank @Size(max = 50) String loginId,
        @NotBlank @Email @Size(max = 255) String email,
        @NotBlank @Size(min = 8, max = 72) String password,
        @NotBlank @Size(max = 50) String nickname
) {}
