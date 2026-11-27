package org.cloud.notes.controller;

import java.net.URI;
import java.security.Principal;
import java.util.List;

import org.cloud.notes.dto.NoteCreateRequestDto;
import org.cloud.notes.dto.NoteDto;
import org.cloud.notes.dto.UserDto;
import org.cloud.notes.mapper.UserMapper;
import org.cloud.notes.service.NoteService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/notes")
public class NoteController {
	
	private final NoteService noteService;
	private final UserMapper userMapper;
	
	@GetMapping//노트 목록을 반환
	public List<NoteDto> list(Principal principal) {
		return noteService.selectNotesByUserId(currentUserId(principal));
	}
	
	
	
	@GetMapping("/{id}")//해당 노트 번호를 반환
	public NoteDto detail(@PathVariable("id") Long id, Principal principal) {
		NoteDto note = noteService.selectNoteById(id,currentUserId(principal));
		
		if(note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		return note;
	}
	
	
	
    @PostMapping
    public ResponseEntity<Void> create(@Valid @RequestBody NoteCreateRequestDto request,
            Principal principal) {
        Long id = noteService.createNote(currentUserId(principal), request.parentNoteId(),
                request.title(), request.content());

        if (id == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "상위 노트를 찾을 수 없습니다.");
        }

        return ResponseEntity.created(URI.create("/api/notes/" + id)).build();
    }

    @PatchMapping("/{id}")
    public ResponseEntity<Void> update(@PathVariable("id") Long id,
            @Valid @RequestBody NoteUpdateRequest request, Principal principal) {
        String title = request.title();
        String content = request.content();
        if ((title == null && content == null) || (title != null && title.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "수정할 제목이나 본문을 확인해 주세요.");
        }

        if (!noteService.updateNote(id, currentUserId(principal), title, content)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") Long id, Principal principal) {
        if (!noteService.deleteNote(id, currentUserId(principal))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ResponseEntity.noContent().build();
    }

    public record NoteUpdateRequest(@Size(max = 200) String title, String content) {}

	private Long currentUserId(Principal principal) {
		UserDto user = userMapper.selectByLoginId(principal.getName());
		
		if(user == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
		}
		
		return user.getId();
	}
	
	@GetMapping("/trash")
	public List<NoteDto> listTrashedNotes(Principal principal) {
		return noteService.listTrashedNotes(currentUserId(principal));
	}//휴지통목록 조회

	@PatchMapping("/trash/{id}/restore")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void restoreNote(@PathVariable("id") Long id, Principal principal) {
		if (!noteService.restoreNote(id, currentUserId(principal))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
	}//노트복원
	@DeleteMapping("/trash/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void permanentlyDeleteNote(@PathVariable("id") Long id, Principal principal) {
		if (!noteService.permanentlyDeleteNote(id, currentUserId(principal))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		} 
	}//노트 삭제
	
	@DeleteMapping("/trash")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void emptyTrash(Principal principal) {
		noteService.emptyTrash(currentUserId(principal));
	}//id를 통해 해당 사용자의 휴지통 전체비움
	
	//휴지통상세조회
	@GetMapping("/trash/{id}")
	public NoteDto getTrashDetail(@PathVariable("id") Long id, Principal principal) {
		NoteDto note = noteService.getTrashDetail(currentUserId(principal), id);
		
		if (note == null) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		
		return note;
	}
}
