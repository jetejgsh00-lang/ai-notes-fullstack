package org.cloud.notes.controller;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLConnection;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

import org.cloud.notes.dto.PostCommentDto;
import org.cloud.notes.dto.PostDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.ImageStorageService;
import org.cloud.notes.service.PostCommentService;
import org.cloud.notes.service.PostService;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/posts")
@RequiredArgsConstructor
// 공개 게시글, 첨부 이미지와 댓글 API를 제공한다.
public class PostController {

    private final PostService postService;
    private final UserMapper userMapper;
    private final ImageStorageService imageStorageService;
    private final PostCommentService postCommentService;

    @GetMapping
    public PostService.PostPage list(
            @RequestParam(name = "page", defaultValue = "1") int page,
            @RequestParam(name = "room", required = false) String room,
            @RequestParam(name = "field", defaultValue = "all") String field,
            @RequestParam(name = "q", defaultValue = "") String q) {
        return postService.selectPosts(page, room, field, q);
    }

    @GetMapping("/{id}")
    public ResponseEntity<PostDto> detail(@PathVariable("id") Long id) {
        PostDto post = postService.selectPostById(id);
        return post == null ? ResponseEntity.notFound().build() : ResponseEntity.ok(post);
    }

    //댓글조회
    @GetMapping("/{postId}/comments")
    public List<PostCommentDto> listComments(@PathVariable("postId") Long postId) {
		return postCommentService.listComments(postId);
	}
    //댓글등록 //ResponseEntity 서버가 프런트에 돌려줄 HTTP 응답을 만듬
    //@Valid 실행전 입력값 검사 //@RequestBody는 브라우저가 보낸 JSON을 CommentWriteRequest로 바꿔
    @PostMapping("/{postId}/comments")
    public ResponseEntity<Long> createComment(@PathVariable("postId")Long postId, @Valid @RequestBody CommentWriteRequest request, Principal principal) {
		Long commentId = postCommentService.createComment(postId, currentUserId(principal), request.content().strip(), request.parentCommentId());
		return ResponseEntity.status(HttpStatus.CREATED).body(commentId);
	}
    //댓글수정
    @PutMapping("/{postId}/comments/{commentId}")
    public ResponseEntity<Void> updateComment(@PathVariable("postId") Long postId, @PathVariable("commentId") Long commentId, @Valid @RequestBody CommentWriteRequest request, Principal principal) {
		boolean updated = postCommentService.updateComment(postId, commentId, currentUserId(principal), request.content().strip());

		if (!updated) {
			return ResponseEntity.notFound().build();
		}

		return ResponseEntity.noContent().build();
	}
    //삭제
    @DeleteMapping("/{postId}/comments/{commentId}")
    public ResponseEntity<Void> deleteComment(@PathVariable("postId") Long postId, @PathVariable("commentId") Long commentId, Principal principal) {
		boolean deleted = postCommentService.deleteComment(postId, commentId, currentUserId(principal));

		if (!deleted) {
			return ResponseEntity.notFound().build();
		}

		return ResponseEntity.noContent().build();
	}



    @GetMapping("/{id}/images/{imageId}")
    public ResponseEntity<Resource> readPostImage(@PathVariable("id") Long id, @PathVariable("imageId") UUID imageId) throws IOException {
        if (postService.selectPostById(id) == null) {
            return ResponseEntity.notFound().build();
        }

        Resource image;
        try {
            image = imageStorageService.loadPostImage(id, imageId);
        } catch (ResponseStatusException e) {
            if (e.getStatusCode().equals(HttpStatus.NOT_FOUND)) {
                return ResponseEntity.notFound().build();
            }
            throw e;
        }

        try (var input = new BufferedInputStream(image.getInputStream())){
            String type = URLConnection.guessContentTypeFromStream(input);
            if (!"image/jpeg".equals(type) && !"image/png".equals(type) && !"image/gif".equals(type)) {
                return ResponseEntity.notFound().build();
            }

            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(type))
                    .body(image);
        }
    }


    @PostMapping
    public ResponseEntity<Void> create(@Valid @RequestBody PostWriteRequest request,
            Principal principal) {
        Long id = postService.createPost(currentUserId(principal), request.title(), request.content(), request.contentBlocks(), request.category(), request.roomId());
        return ResponseEntity.created(URI.create("/api/posts/" + id)).build();
    }

    @PutMapping("/{id}")
    public ResponseEntity<Void> update(@PathVariable("id") Long id,
            @Valid @RequestBody PostWriteRequest request, Principal principal) {
        if (!postService.updatePost(id, currentUserId(principal), request.title(), request.content(), request.contentBlocks(), request.category())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") Long id, Principal principal) {
        if (!postService.deletePost(id, currentUserId(principal))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }

    private Long currentUserId(Principal principal) {
        UserDto user = userMapper.selectByLoginId(principal.getName());
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return user.getId();
    }

    public record PostWriteRequest(
            @NotBlank @Size(max = 200) String title,
            // MySQL TEXT 용량을 넘지 않도록 일반 본문을 제한한다.
            @NotBlank @Size(max = 16_000, message = "본문은 16,000자 이하여야 합니다.") String content,
            // 편집기 블록은 서식을 포함한 JSON 문자열 전체 길이를 검사한다.
            @Size(max = 262_144, message = "편집기 본문 데이터가 너무 큽니다.") String contentBlocks,
            @Size(max = 50) String category,
            @Size(max = 24) String roomId
    ) {}
    //댓글용
    public record CommentWriteRequest(
            @NotBlank @Size(max = 1000) String content,
            @Positive Long parentCommentId
    ) {}
}
