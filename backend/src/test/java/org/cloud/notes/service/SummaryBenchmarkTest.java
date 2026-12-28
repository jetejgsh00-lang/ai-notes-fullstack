package org.cloud.notes.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;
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

        @Bean AiService service(GeminiUsageService usage, AiKeyService keys) {
            var client = builder.build();
            return new AiServiceImpl(usage, null, null, null, JSON, keys, null, null, null,
                    new AiConfig.Gemini(client, "demo", "image"), new AiConfig.Groq(client, "demo"),
                    new AiConfig.Limits(48000, 3072), new AiConfig.BenchmarkClients(client, client));
        }
    }

    @Autowired WebApplicationContext context;
    @Autowired Config config;
    @Autowired AiService service;
    @MockitoBean AiKeyService keys;
    @MockitoBean GeminiUsageService usage;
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
        verify(usage).record(7L, 805);
        verify(usage).record(7L, 115);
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
        verifyNoMoreInteractions(keys);
        verifyNoInteractions(usage);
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
        verify(usage).record(7L, 400);
        verify(usage).record(7L, null);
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
