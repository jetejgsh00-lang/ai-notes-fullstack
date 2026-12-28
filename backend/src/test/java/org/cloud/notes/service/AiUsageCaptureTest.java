package org.cloud.notes.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.cloud.notes.config.AiConfig;
import org.cloud.notes.dto.ImageGenerateRequestDto;
import org.cloud.notes.dto.NoteDto;
import org.cloud.notes.dto.WidgetSummaryMode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// 실제 키나 외부 호출 없이 서비스가 어떤 요청을 사용량으로 기록하는지 검증한다.
class AiUsageCaptureTest {
    private static final String HOST = "https://provider.invalid";
    private static final String GEMINI = HOST + "/v1beta/models/text:generateContent";
    private static final String GROQ = HOST + "/openai/v1/chat/completions";
    private static final String IMAGE = HOST + "/v1beta/interactions";
    private static final String EVIDENCE = """
            {"evidence":[{"captureIndex":1,"fact":"오류 코드 E42"}]}
            """;
    private static final String CAPTURE_PAGE = """
            {"intro":"메모 요약","captures":[{"captureIndex":1,"description":"E42 확인"}]}
            """;
    private static final List<WidgetSummaryMode> MODES = List.of(
            WidgetSummaryMode.ECONOMY, WidgetSummaryMode.STANDARD, WidgetSummaryMode.DETAIL);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final List<JsonNode> requests = new ArrayList<>();
    private final AiUsageService usage = mock(AiUsageService.class);
    private MockRestServiceServer server;
    private AiService service;

    @BeforeEach
    void setup() {
        var builder = RestClient.builder().baseUrl(HOST);
        server = MockRestServiceServer.bindTo(builder).build();
        var client = builder.build();
        var notes = mock(NoteService.class);
        var note = new NoteDto();
        note.setContent("연습 노트");
        when(notes.selectNoteById(3L, 7L)).thenReturn(note);
        var keys = mock(AiKeyService.class);
        when(keys.requireGeminiKey(7L)).thenReturn("test");
        when(keys.requireGroqKey(7L)).thenReturn("test");
        service = new AiServiceImpl(usage, notes, null, null, JSON, keys, null, null,
                mock(TransactionTemplate.class), new AiConfig.Gemini(client, "text", "image"),
                new AiConfig.Groq(client, "chat"), new AiConfig.Limits(48000, 3072),
                new AiConfig.BenchmarkClients(client, client));
    }

    private void gemini(String answer) {
        // 입력과 출력의 합이 공급자 총계와 다를 때도 원래 총계를 사용한다.
        server.expect(requestTo(GEMINI)).andExpect(req -> requests.add(
                JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8))))
                .andRespond(withSuccess("""
                {"usageMetadata":{"promptTokenCount":11,"candidatesTokenCount":4,"totalTokenCount":21},
                 "candidates":[{"content":{"parts":[{"text":%s}]}}]}
                """.formatted(JSON.writeValueAsString(answer)), MediaType.APPLICATION_JSON));
    }

    private void groq(String answer) {
        server.expect(requestTo(GROQ)).andExpect(req -> requests.add(
                JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8))))
                .andRespond(withSuccess("""
                {"usage":{"prompt_tokens":12,"completion_tokens":8,"total_tokens":20},
                 "choices":[{"message":{"content":%s}}]}
                """.formatted(JSON.writeValueAsString(answer)), MediaType.APPLICATION_JSON));
    }

    @Test
    void groupsDefaultSummaryQuestionQuizAndEditByFeature() {
        gemini("요약");
        groq("답변");
        gemini("퀴즈");
        gemini("수정");
        service.summarizeNote(7L, 3L, "", null, null, null, null, null);
        service.summarizeNote(7L, 3L, "추가 질문", "요약", null, null, null, "groq");
        service.summarizeNote(7L, 3L, "", null, null, "quiz", null, "gemini");
        service.summarizeNote(7L, 3L, "일부 수정", null, null, "edit", null, "gemini");
        server.verify();
        for (String feature : List.of("SUMMARY", "QUIZ", "EDIT")) {
            verify(usage).record(7L, "Gemini", "text", feature, 11, 4, 21);
        }
        verify(usage).record(7L, "Groq", "chat", "CHAT", 12, 8, 20);
        verifyNoMoreInteractions(usage);
    }

    @Test
    void cachedCaptureDoesNotCountAsAnotherGeminiCall() {
        var png = new MockMultipartFile("image", "capture.png", "image/png", new byte[] {1});
        gemini(EVIDENCE);
        groq(CAPTURE_PAGE);
        groq(CAPTURE_PAGE);
        for (int i = 0; i < 2; i++) {
            var result = service.summarizeWidgetDraft(7L, "메모", List.of(png), true, "", "", WidgetSummaryMode.STANDARD);
            assertEquals(i == 0 ? 11 : 0, result.usage().getFirst().inputTokens());
            assertEquals(12, result.usage().getLast().inputTokens());
        }
        server.verify();
        verify(usage).record(7L, "Gemini", "text", "CAPTURE", 11, 4, 21);
        verify(usage, times(2)).record(7L, "Groq", "chat", "WIDGET", 12, 8, 20);
        verifyNoMoreInteractions(usage);
    }

    @Test
    void separatesCaptureCacheByModeAndReportsBothProviderLimits() {
        // 같은 이미지와 초점이라도 모드를 바꾸면 이전 모드의 캡처 근거를 재사용하지 않는다.
        var png = new MockMultipartFile("image", "capture.png", "image/png", new byte[] {1});
        for (var mode : MODES) {
            gemini(EVIDENCE);
            groq(CAPTURE_PAGE);
        }
        int previousGemini = 0;
        int previousGroq = 0;
        for (var mode : MODES) {
            var result = service.summarizeWidgetDraft(7L, "메모", List.of(png), true, "요약", "오류 코드", mode);
            var gemini = requests.get(requests.size() - 2);
            var groq = requests.getLast();
            assertEquals("application/json", gemini.at("/generationConfig/responseMimeType").asText());
            assertEquals("json_object", groq.at("/response_format/type").asText());
            assertTrue(gemini.at("/contents/0/parts/0/text").asText().contains("오류 코드"));
            assertTrue(groq.at("/messages/0/content").asText().contains("E42"));
            assertEquals("메모 요약", result.summary());
            assertEquals(1, result.captures().getFirst().captureIndex());
            assertEquals("E42 확인", result.captures().getFirst().description());

            int geminiLimit = gemini.at("/generationConfig/maxOutputTokens").asInt();
            int groqLimit = groq.path("max_completion_tokens").asInt();
            assertTrue(geminiLimit > previousGemini, mode.name());
            assertTrue(groqLimit > previousGroq, mode.name());
            assertEquals(geminiLimit, result.usage().getFirst().outputLimit());
            assertEquals(groqLimit, result.usage().getLast().outputLimit());
            previousGemini = geminiLimit;
            previousGroq = groqLimit;
        }
        server.verify();
    }

    @Test
    void appliesModeToTextOnlyMemosWithoutRequestingCaptureJson() {
        for (var mode : MODES) {
            gemini("메모 요약");
            groq("메모 요약");
        }
        int previousGemini = 0;
        int previousGroq = 0;
        for (var mode : MODES) {
            var direct = service.summarizeWidgetDraft(7L, "메모", List.of(), false, "", "", mode);
            var gemini = requests.getLast();
            int geminiLimit = gemini.at("/generationConfig/maxOutputTokens").asInt();
            assertTrue(geminiLimit > previousGemini, mode.name());
            assertEquals(geminiLimit, direct.usage().getFirst().outputLimit());
            assertFalse(gemini.path("generationConfig").has("responseMimeType"));
            previousGemini = geminiLimit;

            var text = service.summarizeWidgetDraft(7L, "메모", List.of(), true, "", "", mode);
            var groq = requests.getLast();
            int groqLimit = groq.path("max_completion_tokens").asInt();
            assertTrue(groqLimit > previousGroq, mode.name());
            assertEquals(groqLimit, text.usage().getFirst().outputLimit());
            assertFalse(groq.has("response_format"));
            previousGroq = groqLimit;
        }
        server.verify();
    }

    @Test
    void rejectsIncompleteEvidenceBeforeCallingGroq() {
        gemini("{\"evidence\":[]}");
        var png = new MockMultipartFile("image", "capture.png", "image/png", new byte[] {1});
        var error = assertThrows(ResponseStatusException.class, () ->
                service.summarizeWidgetDraft(7L, "메모", List.of(png), true, "", "", WidgetSummaryMode.ECONOMY));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        server.verify();
        verify(usage).record(7L, "Gemini", "text", "CAPTURE", 11, 4, 21);
        verifyNoMoreInteractions(usage);
    }

    @Test
    void pageAndStandaloneImageUseDifferentGeminiModels() {
        gemini("{\"content\":\"초안\"}");
        server.expect(requestTo(IMAGE)).andRespond(withSuccess("""
                {"status":"completed","usage":{"total_input_tokens":5,"total_output_tokens":80,"total_tokens":90},
                 "steps":[{"type":"model_output","content":[{"type":"image","mime_type":"image/png","data":"AQ=="}]}]}
                """, MediaType.APPLICATION_JSON));
        service.proposePage(7L, 3L, "새 페이지", null, null);
        service.generateImage(7L, 3L, new ImageGenerateRequestDto("tree", null, "1:1"));
        server.verify();
        verify(usage).record(7L, "Gemini", "text", "PAGE", 11, 4, 21);
        verify(usage).record(7L, "Gemini", "image", "IMAGE", 5, 80, 90);
        verifyNoMoreInteractions(usage);
    }

    @Test
    void ignoresFailedImageInteractionEvenWithHttp200() {
        server.expect(requestTo(IMAGE)).andRespond(withSuccess("""
                {"status":"failed","steps":[]}
                """, MediaType.APPLICATION_JSON));
        assertThrows(ResponseStatusException.class, () ->
                service.generateImage(7L, 3L, new ImageGenerateRequestDto("tree", null, "1:1")));
        server.verify();
        verifyNoInteractions(usage);
    }

    @Test
    void countsSuccessfulCaptureEvenWhenGroqReturnsAnError() {
        gemini(EVIDENCE);
        server.expect(requestTo(GROQ)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        var png = new MockMultipartFile("image", "capture.png", "image/png", new byte[] {1});
        assertThrows(ResponseStatusException.class, () ->
                service.summarizeWidgetDraft(7L, "메모", List.of(png), true, "", "", WidgetSummaryMode.STANDARD));
        server.verify();
        verify(usage).record(7L, "Gemini", "text", "CAPTURE", 11, 4, 21);
        verifyNoMoreInteractions(usage);
    }
}
