package org.cloud.notes;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
// 만료된 로그인 실패 기록과 오래된 AI 노트 대화를 정리하는 예약 작업을 활성화한다.
@EnableScheduling
public class AinoteProjectApplication {

    public static void main(String[] args) {
        // 개발 중에도 코드 변경으로 서버가 자동 재시작되지 않도록 한다.
        System.setProperty("spring.devtools.restart.enabled", "false");
        SpringApplication.run(AinoteProjectApplication.class, args);
    }
}
