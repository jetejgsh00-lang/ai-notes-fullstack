package org.cloud.notes.dto;

// 포스트잇 정리에만 적용한다. 클라이언트는 임의의 토큰 수 대신 모드만 선택한다.
public enum WidgetSummaryMode {
    ECONOMY, STANDARD, DETAIL;

    public String textStyle() {
        return switch (this) {
            case ECONOMY -> "Key points only, up to 3 short bullets.";
            case STANDARD -> "Summarize the key points with essential context.";
            case DETAIL -> "Explain the key points, supporting details and steps. Preserve exact values and code.";
        };
    }

    public String evidenceStyle() {
        return switch (this) {
            case ECONOMY -> "One short fact per image.";
            case STANDARD -> "Summarize each image in 1-2 sentences.";
            case DETAIL -> "Include relevant labels, values, steps and error messages in each fact.";
        };
    }

    public String pageStyle() {
        return switch (this) {
            case ECONOMY -> "At most two short intro sentences and one short sentence per image.";
            case STANDARD -> "Brief intro and 1-2 sentences per image.";
            case DETAIL -> "Explain the context, steps and key details in the intro and each image description.";
        };
    }
}
