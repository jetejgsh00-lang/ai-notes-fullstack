package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.NoteDto;

public interface NoteMapper {
	// 노트를 저장하고 저장된 행 수를 반환
    int insertNote(NoteDto note);

    List<NoteDto> selectBenchmarkNotes(@Param("userId") Long userId);

    //해당id에 맞는 회원의 노트목록을 조회
    List<NoteDto> selectNotesByUserId(@Param("userId") Long userId);

  //노트 번호와 사용자 id에 맞는 노트내용(한건)을 조회
    NoteDto selectNoteById(@Param("id") Long id,@Param("userId") Long userId);

    //이동할자료를 잠그고 조회
    NoteDto selectNoteByIdForUpdate(@Param("id") Long id,@Param("userId")Long userId);
    
    int updateNote(NoteDto note);

    int deleteNoteById(@Param("id") Long id, @Param("userId") Long userId);
    
    //휴지통
    List<NoteDto> selectTrashedNotes(@Param("userId") Long userId);//휴지통 목록조회

    NoteDto selectTrashDetail(@Param("userId") Long userId, @Param("id") Long id);

    int restoreNoteById(@Param("id") Long id, @Param("userId") Long userId);//휴지통의 노트 복원
    
    int permanentlyDeleteNoteById(@Param("id") Long id, @Param("userId") Long userId);//휴지통 노트 영구 삭제
    
    int emptyTrash(@Param("userId") Long userId);//내자료만 삭제

    // 즐겨찾기 목록을 최근 등록순으로 조회한다.
    List<NoteDto> selectFavoriteNotes(@Param("userId") Long userId);

    // 내 활성 자료를 즐겨찾기에 등록한다.
    int insertFavorite(@Param("userId") Long userId, @Param("id") Long id);

    // 내 즐겨찾기를 해제한다.
    int deleteFavorite(@Param("userId") Long userId, @Param("id") Long id);

    // 이미 등록된 활성 자료인지 확인한다.
    boolean existsActiveFavorite(@Param("userId") Long userId, @Param("id") Long id);

    int updateNoteCategory(@Param("id") Long id, @Param("userId")Long userId, @Param("categoryId")Long categoryId);

    // 하위 페이지를 최상위 자료로 옮긴다.
    int moveChildNoteToCategory(@Param("id")Long id, @Param("userId")Long userId, @Param("categoryId") Long categoryId);
}
