package org.cloud.notes;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling//30일 삭제 스케줄 실행
public class AinoteProjectApplication {

	public static void main(String[] args) {
		 System.setProperty("spring.devtools.restart.enabled", "false");
		SpringApplication.run(AinoteProjectApplication.class, args);
	}

	@EventListener(ApplicationReadyEvent.class)
	public void openBrowser() {
		try {
			new ProcessBuilder(
					"rundll32",
					"url.dll,FileProtocolHandler",
					"http://localhost:5173"

					).start();
		} catch (Exception e) {
			// TODO: handle exception
			e.printStackTrace();
		}
	}
}
