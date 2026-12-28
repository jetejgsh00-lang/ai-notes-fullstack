package org.cloud.notes.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

public record AiUsageReport(String period, long asOf, long pending, List<AiUsageService.ModelUsage> models,
                            List<PeriodRow> series, List<FeatureRow> features) {
    public record PeriodRow(String label, String provider, long requests, Long inputTokens, Long outputTokens, Long totalTokens) {}
    public record FeatureRow(String feature, String provider, long requests, Long inputTokens, Long outputTokens, Long totalTokens) {}

    private record Key(String label, String provider) {}
    private record Counts(long requests, Long input, Long output, Long total) {
        private static Long plus(Long a, Long b) {
            if (a == null || b == null) return null;
            return a + b;
        }

        Counts add(Counts other) {
            return new Counts(requests + other.requests, plus(input, other.input),
                    plus(output, other.output), plus(total, other.total));
        }
    }

    // 같은 일별 통계로 추이와 기능별 합계를 만든다. 호출이 없는 날짜도 두 제공사를 모두 반환한다.
    static final class Buckets {
        private final String period;
        private final LocalDate start;
        private final DateTimeFormatter label;
        private final Map<Key, Counts> series = new LinkedHashMap<>();
        private final Map<Key, Counts> features = new LinkedHashMap<>();

        Buckets(String period, LocalDate today) {
            this.period = period;
            start = switch (period) {
                case "day" -> today.minusDays(6);
                case "week" -> bucket(today).minusWeeks(7);
                case "month" -> bucket(today).minusMonths(5);
                default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "조회 기간이 올바르지 않습니다.");
            };
            label = DateTimeFormatter.ofPattern("month".equals(period) ? "yy.MM" : "MM/dd");
            for (var cursor = start; !cursor.isAfter(today); cursor = next(cursor)) {
                for (var provider : List.of("Gemini", "Groq")) {
                    series.put(new Key(cursor.format(label), provider), new Counts(0, 0L, 0L, 0L));
                }
            }
        }

        LocalDate start() { return start; }

        private LocalDate bucket(LocalDate day) {
            return switch (period) {
                case "week" -> day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
                case "month" -> day.withDayOfMonth(1);
                default -> day;
            };
        }

        private LocalDate next(LocalDate date) {
            return switch (period) {
                case "week" -> date.plusWeeks(1);
                case "month" -> date.plusMonths(1);
                default -> date.plusDays(1);
            };
        }

        void add(LocalDate day, String provider, String feature, long requests, Long input, Long output, Long total) {
            var counts = new Counts(requests, input, output, total);
            series.merge(new Key(bucket(day).format(label), provider), counts, Counts::add);
            features.merge(new Key(feature, provider), counts, Counts::add);
        }

        AiUsageReport finish(long asOf, long pending, List<AiUsageService.ModelUsage> models) {
            var periods = series.entrySet().stream().map(entry -> {
                var k = entry.getKey();
                var v = entry.getValue();
                return new PeriodRow(k.label, k.provider, v.requests, v.input, v.output, v.total);
            }).toList();
            var breakdown = features.entrySet().stream().map(entry -> {
                var k = entry.getKey();
                var v = entry.getValue();
                return new FeatureRow(k.label, k.provider, v.requests, v.input, v.output, v.total);
            }).toList();
            return new AiUsageReport(period, asOf, pending, models, periods, breakdown);
        }
    }
}
