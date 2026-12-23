package org.cloud.notes.service;

import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.cloud.notes.dto.PostDto;
import org.cloud.notes.dto.PostSummaryDto;
import org.cloud.notes.mapper.PostMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;


import lombok.RequiredArgsConstructor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@RequiredArgsConstructor
// 게시글과 공유 이미지 복사본의 저장·정리를 처리한다.
public class PostServiceImpl implements PostService {

    private static final int POSTS_PER_PAGE = 10;
    private static final Set<String> SEARCH_FIELDS = Set.of(
            "all", "title", "content", "author", "date", "hashtag");
    private static final Pattern NOTE_IMAGE_PATH = Pattern.compile(
            "/api/notes/([1-9][0-9]*)/images/([0-9a-fA-F-]{36})"
            ); //파일이름 범위
    //원본 노트 번호 이미지id

    private final PostMapper postMapper;
    private final ObjectMapper objectMapper;
    private final NoteService noteService;
    private final ImageStorageService imageStorageService;

    @Override
    @Transactional(readOnly = true)
    public PostPage selectPosts(int page, String room, String field, String keyword) {
        String roomFilter = room == null || room.isBlank() ? null : room;
        String searchField = SEARCH_FIELDS.contains(field) ? field : "all";
        String query = keyword.strip().toLowerCase(Locale.ROOT);
        long total = postMapper.countPosts(roomFilter, searchField, query);

        // 마지막 페이지의 글이 지워져도 존재하는 마지막 페이지를 보여준다.
        int totalPages = (int) Math.max(1L, (total + POSTS_PER_PAGE - 1) / POSTS_PER_PAGE);
        int currentPage = Math.min(Math.max(page, 1), totalPages);
        long offset = (long) (currentPage - 1) * POSTS_PER_PAGE;
        List<PostSummaryDto> items = total == 0 ? List.of()
                : postMapper.selectPosts(roomFilter, searchField, query, POSTS_PER_PAGE, offset);
        return new PostPage(items, currentPage, totalPages);
    }

    @Override
    public PostDto selectPostById(Long id) {
        return postMapper.selectPostById(id);
    }

    // 노트에서 공유한 이미지가 있으면 게시글 전용 복사본을 만든다.
    @Override
    @Transactional
    public Long createPost(Long userId, String title, String content, String contentBlocks, String category, String roomId) {


        PostDto post = new PostDto();
        post.setUserId(userId);
        post.setTitle(title);
        post.setCategory(category == null ? null : category.strip());
        post.setContent(content);
        JsonNode blocks = validateContentBlocks(contentBlocks);
        // 방을 지정하지 않은 등록 요청은 자유게시판에 넣는다.
        String room = roomId == null || roomId.isBlank() ? "free" : roomId;
        if (!Set.of("questions", "resources", "free").contains(room)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "게시판 방을 확인해 주세요.");
        }
        post.setRoomId(room);
        postMapper.insertPost(post);//게시글 id 생성

        if (blocks != null) {
            Long postId = post.getId();

            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {//복사전에 등록: 2번째가 실패해도 1번째 정리가능하게하려고
                    if (status == TransactionSynchronization.STATUS_ROLLED_BACK) {
                        imageStorageService.deletePostImages(postId);
                    }
                }
            });

            for (JsonNode block : blocks) {
                if ("IMAGE".equals(block.path("type").asText())) {
                    copyImageBlock(userId, post.getId(), (ObjectNode) block);
                }
            }
            post.setContentBlocks(objectMapper.writeValueAsString(blocks));
            postMapper.updatePostContentBlocks(post);

        }
        return post.getId();
    }

    // 글 작성자를 확인한 다음 수정된 블록의 이미지 경로를 검사한다.
    @Override
    public boolean updatePost(Long id, Long userId, String title, String content, String contentBlocks, String category) {
        PostDto existing = postMapper.selectPostById(id);
        if (existing == null || !userId.equals(existing.getUserId())) {
            return false;
        }
        JsonNode blocks = validateContentBlocks(contentBlocks);
        if (blocks != null) {
            String imagePrefix = "/api/posts/" + id + "/images/";

            for (JsonNode block : blocks) {
                if (!"IMAGE".equals(block.path("type").asText())) {
                    continue;
                }

                String src = block.path("src").asText();
                if (!src.startsWith(imagePrefix)) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"이 게시글에 속한이미지만 사용할수있습니다.");

                }

                 String imageId = src.substring(imagePrefix.length());
                    UUID uuid;
                    try {
                        uuid = UUID.fromString(imageId);
                    } catch (IllegalArgumentException e) {
                        throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST, "이미지 ID가 올바르지 않습니다.", e
                        );
                    }

                    if (!uuid.toString().equals(imageId)) {
                        throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST, "이미지 ID가 올바르지 않습니다."
                        );
                    }

                    imageStorageService.loadPostImage(id, uuid);
            }
        }

        PostDto post = new PostDto();
        post.setId(id);
        post.setUserId(userId);
        post.setTitle(title);
        post.setContent(content);
        if (blocks != null) {
            post.setContentBlocks(objectMapper.writeValueAsString(blocks));
        }
        post.setCategory(category == null ? null : category.strip());
        return postMapper.updatePost(post) > 0;
    }

    @Override
    @Transactional
    public boolean deletePost(Long id, Long userId) {
        if (postMapper.deletePostById(id, userId) == 0) {
            return false;
        }

        // DB 삭제가 확정된 뒤 게시글용 이미지 복사본을 정리한다.
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                //afterCompletion DB 트랜잭션이 끝난 뒤 Spring이 호출해 주는 메서드
                if (status == TransactionSynchronization.STATUS_COMMITTED) {//STATUS_COMMITTED DB삭제 확정
                    imageStorageService.deletePostImages(id);
                }
            }
        });
        return true;
    }


    // 게시판에서 허용하는 블록 종류와 각 블록의 데이터 형식을 확인한다.
    private JsonNode validateContentBlocks(String contentBlocks) {
        if (contentBlocks == null) {
            return null;
        }

        JsonNode blocks;
        try {
            blocks = objectMapper.reader()
                .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .readTree(contentBlocks);
        } catch (JacksonException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "블록 JSON 형식이 올바르지 않습니다.");
        }

        if (blocks == null || !blocks.isArray()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "블록은 JSON 배열이어야 합니다.");
        }

        Set<String> ids = new HashSet<>();
        for (JsonNode block : blocks) {
            JsonNode id = block.path("id");
            if (!id.isTextual() || id.asText().isBlank() || !ids.add(id.asText())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "블록 ID가 비어 있거나 중복되었습니다.");
            }

            boolean valid = switch (block.path("type").asText()) {
                case "TEXT" -> block.path("text").isTextual();
                case "HEADING" -> {
                    JsonNode level = block.path("level");
                    yield block.path("text").isTextual()
                        && level.isIntegralNumber()
                        && level.canConvertToInt()
                        && level.asInt() >= 1 && level.asInt() <= 5;
                }
                // 게시글 등록과 수정에서 코드 블록의 형식을 확인한다.
                case "CODE" -> block.path("text").isTextual() && block.path("language").isTextual();
                case "DIVIDER" -> true;
                case "TABLE" -> isValidTableCells(block.path("cells"));
                case "IMAGE" -> block.path("src").isTextual() && block.path("alt").isTextual();

                default -> false;
            };
            if (!valid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않거나 형식이 잘못된 블록입니다.");
            }

        }
        return blocks;//모든 블록을 검사한뒤 반환
    }


    //이미지의 원본 주소 = 사용자의 노트 와같은지 비교
    private void validateImageSource(Long userId, Long noteId) {
        if (noteService.selectNoteById(noteId, userId) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "공유할 이미지의 원본 노트를 찾을 수 없습니다.");
        }
    }


    private NoteImageSource parseNoteImageSource(String src) {
        var matcher = NOTE_IMAGE_PATH.matcher(src);
        if (matcher.matches()) {
            try {
                Long noteId = Long.valueOf(matcher.group(1));
                UUID imageId = UUID.fromString(matcher.group(2));
                return new NoteImageSource(noteId, imageId);
            } catch (IllegalArgumentException e) {//IllegalArgumentException(메서드값이 올바르지않을때 사용하는 예외처리)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"이미지 주소의 식별자가 올바르지않습니다.",e);
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "노트 이미지 주소가 올바르지않습니다.");
    }



    private void copyImageBlock(Long userId, Long postId, ObjectNode block) {
        JsonNode src = block.path("src");
        if (!src.isTextual() || !block.path("alt").isTextual()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이미지 블록 형식이 올바르지 않습니다.");
        }

        NoteImageSource source = parseNoteImageSource(src.asText());
        validateImageSource(userId, source.noteId());

        String publicSrc = imageStorageService.copyToPost(userId, source.noteId(), source.imageId(), postId);

        block.put("src", publicSrc);
    }

    private record NoteImageSource(Long noteId, UUID imageId) {}

    private boolean isValidTableCells(JsonNode cells) {
        if (!cells.isArray()) {
            return false;
        }
        for (JsonNode row : cells) {
            if (!row.isArray()) {
                return false;
            }
            for (JsonNode cell : row) {
                if (!cell.isTextual()) {
                    return false;
                }
            }
        }
        return true;
    }
}
