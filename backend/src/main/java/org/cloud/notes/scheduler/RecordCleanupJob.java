package org.cloud.notes.scheduler;

import java.time.LocalDateTime;
import java.time.ZoneId;

import org.cloud.notes.mapper.ChatRoomMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;


@Component
@RequiredArgsConstructor
public class RecordCleanupJob {

	private final ChatRoomMapper chatRoomMapper;

	//마지막 활동이 30일보다 오래된 ai 노트 대화기록을 정리
	//@Scheduled 정해진 시간에 자동 실행하라고 표시
	@Scheduled(cron = "0 0 3 * * *", zone = "Asia/Seoul")
	public void cleanupExpiredPromptHistory() {
		LocalDateTime cutoff =  LocalDateTime.now(ZoneId.of("Asia/Seoul"))
				.minusDays(30);

		chatRoomMapper.deleteExpiredPromptHistory(cutoff);
	}

}
