package org.cloud.notes.service;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

@Service
public class WidgetAccountLinkService {

	private record Link(Long userId, Instant expiresAt) {}

	private final ConcurrentHashMap<String, Link> links = new ConcurrentHashMap<>();

	//로그인한 회원의 계정전환 코드를 1분동안 발급
	public String issue(Long userId) {
		Instant now = Instant.now();
		links.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(now));

		String code = UUID.randomUUID().toString();
		links.put(code, new Link(userId, now.plusSeconds(60)));
		return code;
	}
	// 코드를 사용한 즉시 제거해서 다시쓸수 없게함
	public Long redeem(String code) {
		if (code == null) return null;

		Link link = links.remove(code);
		if (link == null || !link.expiresAt().isAfter(Instant.now())) {
			return null;
		}

		return link.userId();
	}
}
