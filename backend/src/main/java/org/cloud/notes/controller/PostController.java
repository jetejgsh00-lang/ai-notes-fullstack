package org.cloud.notes.controller;

import java.net.URI;
import java.security.Principal;
import java.util.List;

import org.cloud.notes.dto.PostDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.PostService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/posts")
@RequiredArgsConstructor
public class PostController {

    private final PostService postService;
    private final UserMapper userMapper;

    @GetMapping
    public List<PostDto> list() {
        return postService.selectPosts();
    }

    @GetMapping("/{id}")
    public PostDto detail(@PathVariable("id") Long id) {
        PostDto post = postService.selectPostById(id);
        if (post == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return post;
    }

    @PostMapping
    public ResponseEntity<Void> create(@Valid @RequestBody PostWriteRequest request,
            Principal principal) {
        Long id = postService.createPost(currentUserId(principal), request.title(), request.content());
        return ResponseEntity.created(URI.create("/api/posts/" + id)).build();
    }

    @PutMapping("/{id}")
    public ResponseEntity<Void> update(@PathVariable("id") Long id,
            @Valid @RequestBody PostWriteRequest request, Principal principal) {
        if (!postService.updatePost(id, currentUserId(principal), request.title(), request.content())) {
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
            @NotBlank String content
    ) {}
}
