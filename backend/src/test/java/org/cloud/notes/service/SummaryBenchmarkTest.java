package org.cloud.notes.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.cloud.notes.config.AiConfig;
import org.cloud.notes.config.SecurityConfig;
import org.cloud.notes.controller.NoteController;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.ChatRoomMapper;
import org.cloud.notes.mapper.UserMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

// 실제 보안 필터와 서비스까지 실행하되, 외부 API와 키 저장소는 테스트용으로 대체한다.
@SpringJUnitWebConfig(classes = {SecurityConfig.class, NoteController.class, SummaryBenchmarkTest.Config.class})
class SummaryBenchmarkTest {
    static final String URL = "/api/notes/ai-usage/summary-benchmark";
    static final String HOST = "https://provider.invalid";
    static final String GROQ = HOST + "/openai/v1/chat/completions";
    static final String GEMINI = HOST + "/v1beta/models/demo:generateContent";
    static final JsonMapper JSON = JsonMapper.builder().build();

    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    static class Config {
        final RestClient.Builder builder = RestClient.builder().baseUrl(HOST);
        final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        @Bean AiService service(AiUsageService usage, AiKeyService keys, NoteService notes) {
            var client = builder.build();
            return new AiServiceImpl(usage, notes, null, null, JSON, keys, null, null, null,
                    new AiConfig.Gemini(client, "demo", "image"), new AiConfig.Groq(client, "demo"),
                    new AiConfig.Limits(48000, 3072), new AiConfig.BenchmarkClients(client, client));
        }
    }

    @Autowired WebApplicationContext context;
    @Autowired Config config;
    @Autowired AiService service;
    @MockitoBean AiKeyService keys;
    @MockitoBean AiUsageService usage;
    @MockitoBean UserMapper users;
    @MockitoBean NoteService notes;
    @MockitoBean ChatRoomMapper rooms;
    @MockitoBean ImageStorageService images;
    MockMvc mvc;
    MockRestServiceServer server;

    @BeforeEach
    void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        server = config.server;
        server.reset();
        var member = new UserDto();
        member.setId(7L);
        when(users.selectByLoginId("alice")).thenReturn(member);
        when(keys.requireGeminiKey(7L)).thenReturn("gemini-test-key");
        when(keys.requireGroqKey(7L)).thenReturn("groq-test-key");
    }

    @Test
    void widgetModeControlsRequestAndUsageWithStandardAsDefault() throws Exception {
        // 예전 화면에서 mode 없이 보내는 경우도 표준 설정으로 처리한다.
        var modes = List.of("", "standard", "economy", "detail");
        var limits = List.of(1024, 1024, 512, 2048);
        for (int limit : limits) {
            server.expect(requestTo(GEMINI)).andExpect(req -> {
                var body = JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8));
                assertEquals(limit, body.at("/generationConfig/maxOutputTokens").asInt());
            }).andRespond(withSuccess("""
                {"usageMetadata":{"promptTokenCount":75,"candidatesTokenCount":7,"totalTokenCount":82},
                 "candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"정리 결과"}]}}]}
                """, MediaType.APPLICATION_JSON));
        }
        for (int i = 0; i < modes.size(); i++) {
            var form = multipart("/api/notes/widget-summary").param("text", "메모").with(user("alice")).with(csrf());
            if (!modes.get(i).isEmpty()) form.param("mode", modes.get(i));
            var response = mvc.perform(form).andExpect(status().isOk()).andReturn().getResponse();
            var result = JSON.readTree(response.getContentAsByteArray());
            assertEquals(limits.get(i).intValue(), result.at("/usage/0/outputLimit").asInt());
            assertEquals(7, result.at("/usage/0/outputTokens").asInt());
        }
        server.verify();
    }

    @Test
    void rejectsInvalidWidgetModeBeforeCallingAi() throws Exception {
        mvc.perform(multipart("/api/notes/widget-summary").param("text", "메모").param("mode", "other")
                .with(user("alice")).with(csrf())).andExpect(status().isBadRequest());
        verifyNoInteractions(keys, usage);
        server.verify();
    }

    @Test
    void onlyLoadsUsageForLoggedInMember() throws Exception {
        var endpoint = "/api/notes/ai-usage";
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(endpoint))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(usage);
        when(usage.report(7L, "week")).thenReturn(new AiUsageReport("week", 123, 0, List.of(), List.of(), List.of()));
        var result = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(endpoint)
                .with(user("alice")).param("period", "week").param("userId", "999"))
                .andExpect(status().isOk()).andReturn().getResponse();
        assertEquals("no-store", result.getHeader("Cache-Control"));
        assertEquals("week", JSON.readTree(result.getContentAsByteArray()).path("period").asText());
        verify(usage).report(7L, "week");
    }

    @Test
    void measuresOwnedNoteWithoutSendingImageData() throws Exception {
        var note = new org.cloud.notes.dto.NoteDto();
        note.setTitle("내 실습");
        note.setContent("""
                [{"type":"TEXT","text":"실제 본문"},{"type":"IMAGE","src":"private-image"}]
                """);
        when(notes.selectNoteById(42L, 7L)).thenReturn(note);
        var prompts = new ArrayList<String>();
        for (int i = 0; i < 2; i++) {
            server.expect(requestTo(GEMINI)).andExpect(req -> {
                var body = JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8));
                prompts.add(body.at("/contents/0/parts/0/text").asText());
            }).andRespond(withSuccess("""
                    {"usageMetadata":{"promptTokenCount":400},"candidates":[{"content":{"parts":[{"text":"요약"}]}}]}
                    """, MediaType.APPLICATION_JSON));
        }
        var result = mvc.perform(post(URL).with(user("alice")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"provider":"gemini","copies":1,"noteId":42,"userId":999}
                        """)).andExpect(status().isOk()).andReturn().getResponse();
        assertEquals(42, JSON.readTree(result.getContentAsByteArray()).path("noteId").asInt());
        verify(notes).selectNoteById(42L, 7L);
        assertTrue(prompts.get(0).length() > prompts.get(1).length());
        for (String prompt : prompts) {
            assertTrue(prompt.contains("내 실습") && prompt.contains("실제 본문"));
            assertFalse(prompt.contains("private-image"));
        }
        assertEquals(prompts.get(0).split("\\[Request]", 2)[1], prompts.get(1).split("\\[Request]", 2)[1]);
        server.verify();
    }

    @Test
    void rejectsInaccessibleEmptyOrOversizedNotesBeforeKeyLookup() throws Exception {
        var note = new org.cloud.notes.dto.NoteDto();
        note.setContent("[]");
        when(notes.selectNoteById(42L, 7L)).thenReturn(note);
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> service.compareSummaryTokens(7L, "groq", 1, 99L)).getStatusCode().value());
        assertEquals(422, assertThrows(ResponseStatusException.class,
                () -> service.compareSummaryTokens(7L, "groq", 1, 42L)).getStatusCode().value());
        note.setContent("a".repeat(48001));
        assertEquals(413, assertThrows(ResponseStatusException.class,
                () -> service.compareSummaryTokens(7L, "groq", 1, 42L)).getStatusCode().value());
        verifyNoInteractions(keys, usage);
    }

    @Test
    void usesSessionKeyAndOnlyVariesRules() throws Exception {
        var prompts = new ArrayList<String>();
        for (int input : List.of(805, 115)) {
            server.expect(requestTo(GEMINI)).andExpect(method(HttpMethod.POST))
                .andExpect(header("x-goog-api-key", "gemini-test-key"))
                .andExpect(req -> {
                    var body = JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8));
                    assertEquals(1024, body.at("/generationConfig/maxOutputTokens").asInt());
                    prompts.add(body.at("/contents/0/parts/0/text").asText());
                }).andRespond(withSuccess("""
                    {"usageMetadata":{"promptTokenCount":%d,"candidatesTokenCount":20,"totalTokenCount":%d},
                    "candidates":[{"finishReason":"STOP","content":{"parts":[
                    {"thought":true,"text":"hidden"},{"text":"요약"}]}}]}
                    """.formatted(input, input + 20), MediaType.APPLICATION_JSON));
        }
        var result = mvc.perform(post(URL).with(user("alice")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"provider":"gemini","copies":10,"userId":999,"apiKey":"ignored","text":"private note"}
                    """)).andExpect(status().isOk()).andReturn().getResponse();
        server.verify();
        assertEquals("no-store", result.getHeader("Cache-Control"));
        var json = JSON.readTree(result.getContentAsByteArray());
        assertFalse(json.toString().contains("test-key"));
        assertEquals("gemini", json.path("provider").asText());
        assertEquals(10, json.path("copies").asInt());
        assertEquals("all", json.at("/rows/0/variant").asText());
        assertEquals(805, json.at("/rows/0/input").asInt());
        assertEquals("summary", json.at("/rows/1/variant").asText());
        assertEquals(135, json.at("/rows/1/total").asInt());
        assertEquals("요약", json.at("/rows/1/answer").asText());
        String all = prompts.get(0), selected = prompts.get(1);
        assertTrue(all.startsWith(selected.substring(0, selected.indexOf("\n[Request]"))));
        assertTrue(all.length() > selected.length());
        assertEquals(all.substring(all.indexOf("\n[Request]")), selected.substring(selected.indexOf("\n[Request]")));
        assertEquals(10, selected.split("\\[Source]\\n")[1].lines().count());
        assertFalse(all.contains("private note"));
        verify(usage).record(7L, "Gemini", "demo", "BENCHMARK", 805, 20, 825);
        verify(usage).record(7L, "Gemini", "demo", "BENCHMARK", 115, 20, 135);
        verify(keys).requireGeminiKey(7L);
        verifyNoMoreInteractions(keys, usage);
        verifyNoInteractions(notes, rooms, images);
    }

    @Test
    void readsGroqUsageAndBlocksSimultaneousMeasurements() {
        for (int input : List.of(750, 90)) {
            server.expect(requestTo(GROQ)).andExpect(header("Authorization", "Bearer groq-test-key"))
                .andExpect(req -> {
                    JsonNode body = JSON.readTree(((MockClientHttpRequest) req).getBodyAsString(StandardCharsets.UTF_8));
                    assertEquals("demo", body.path("model").asText());
                    assertEquals(1024, body.path("max_completion_tokens").asInt());
                    assertEquals(HttpStatus.LOCKED, assertThrows(ResponseStatusException.class,
                            () -> service.compareSummaryTokens(7L, "gemini", 1)).getStatusCode());
                }).andRespond(withSuccess("""
                    {"usage":{"prompt_tokens":%d,"completion_tokens":14},
                    "choices":[{"message":{"content":"answer"},"finish_reason":"stop"}]}
                    """.formatted(input), MediaType.APPLICATION_JSON));
        }
        var result = service.compareSummaryTokens(7L, "groq", 50);
        server.verify();
        assertEquals(750, result.rows().get(0).input());
        var row = result.rows().get(1);
        assertEquals(90, row.input());
        assertEquals(14, row.output());
        assertNull(row.total());
        assertEquals("stop", row.finish());
        assertEquals("answer", row.answer());
        verify(keys).requireGroqKey(7L);
        verify(usage).record(7L, "Groq", "demo", "BENCHMARK", 750, 14, null);
        verify(usage).record(7L, "Groq", "demo", "BENCHMARK", 90, 14, null);
        verifyNoMoreInteractions(keys, usage);
    }

    @Test
    void rejectsUnauthorizedAndInvalidRequestsBeforeKeyLookup() throws Exception {
        mvc.perform(post(URL).with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(post(URL).with(user("alice"))).andExpect(status().isForbidden());
        for (String body : List.of("{\"provider\":\"unknown\",\"copies\":1}", "{\"provider\":\"groq\",\"copies\":99}")) {
            mvc.perform(post(URL).with(user("alice")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                    .content(body)).andExpect(status().isBadRequest());
        }
        verifyNoInteractions(keys);
    }

    @Test
    void missingKeyDoesNotCallAnotherProvider() {
        when(keys.requireGroqKey(7L)).thenThrow(new ResponseStatusException(HttpStatus.CONFLICT));
        var failure = assertThrows(ResponseStatusException.class,
                () -> service.compareSummaryTokens(7L, "groq", 1));
        assertEquals(HttpStatus.CONFLICT, failure.getStatusCode());
        verify(keys).requireGroqKey(7L);
        verifyNoMoreInteractions(keys);
        verifyNoInteractions(usage);
        server.verify();
    }

    @Test
    void keepsFirstUsageButNeverEstimatesMissingSecondInput() {
        server.expect(requestTo(GEMINI)).andRespond(withSuccess("""
                {"usageMetadata":{"promptTokenCount":400},"candidates":[{"content":{"parts":[{"text":"첫 번째"}]}}]}
                """, MediaType.APPLICATION_JSON));
        server.expect(requestTo(GEMINI)).andRespond(withSuccess("""
                {"candidates":[{"content":{"parts":[{"text":"두 번째"}]}}]}
                """, MediaType.APPLICATION_JSON));
        assertEquals(HttpStatus.BAD_GATEWAY, assertThrows(ResponseStatusException.class,
                () -> service.compareSummaryTokens(7L, "gemini", 1)).getStatusCode());
        verify(usage).record(7L, "Gemini", "demo", "BENCHMARK", 400, null, null);
        verify(usage).record(7L, "Gemini", "demo", "BENCHMARK", null, null, null);
        verifyNoMoreInteractions(usage);
        server.verify();
    }

    @Test
    void stopsOnFailureAndReleasesLockForNextClick() {
        for (var error : List.of(HttpStatus.SERVICE_UNAVAILABLE, HttpStatus.TOO_MANY_REQUESTS, HttpStatus.FORBIDDEN)) {
            server.reset();
            server.expect(requestTo(GEMINI)).andRespond(withStatus(error).body("private upstream error"));
            var failure = assertThrows(ResponseStatusException.class,
                    () -> service.compareSummaryTokens(7L, "gemini", 1));
            assertEquals(error == HttpStatus.FORBIDDEN ? HttpStatus.CONFLICT : error, failure.getStatusCode());
            assertFalse(failure.getMessage().contains("private upstream error"));
            server.verify();
        }
        verifyNoInteractions(usage);
    }
}
