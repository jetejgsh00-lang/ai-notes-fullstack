package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.UserDto;

@Mapper
public interface UserMapper {

	void insertUser(UserDto user);
	UserDto selectByLoginId(@Param("loginId") String loginId);
}//throws Exception 을 한다면 둘중하나를 호출하는거여서 X
