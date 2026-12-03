package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.NoteCategoryDto;

public interface NoteCategoryMapper {

	List<NoteCategoryDto> selectCategoriesByUserId(@Param("userId") Long userId);

	int insertCategory(NoteCategoryDto category);

	//카테고리 이름변경
	int updateCategoryName(@Param("id")Long id,@Param("userId")Long userId,@Param("name")String name);
	//삭제
	int deleteCategory(@Param("id")Long id,@Param("userId") Long userId);
}
