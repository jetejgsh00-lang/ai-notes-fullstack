package org.cloud.notes.mapper;

import java.util.List;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.cloud.notes.dto.UserDto;

// 가입한 회원을 저장하고 로그인 아이디로 인증에 필요한 정보를 조회한다.
@Mapper
public interface UserMapper {

	void insertUser(UserDto user);
	UserDto selectByLoginId(@Param("loginId") String loginId);
}//throws Exception 을 한다면 둘중하나를 호출하는거여서 X
