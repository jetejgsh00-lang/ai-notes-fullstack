package org.cloud.notes.dto;

import java.util.List;

// 한 번의 실측에서 같은 모델이 반환한 두 응답을 비교한다.
public record SummaryBenchmarkDto(
        String provider, String model, String date, int copies, Long noteId, String noteTitle, List<Row> rows) {
    // 제공하지 않는 출력/총량 통계는 null로 두어 0과 구분한다.
    public record Row(String variant, int input, Integer output, Integer total,
                      long ms, String finish, String answer) {}
}
