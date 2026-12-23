package org.cloud.notes.config;

import javax.sql.DataSource;

import org.apache.ibatis.session.SqlSessionFactory;
import org.mybatis.spring.SqlSessionFactoryBean;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import lombok.RequiredArgsConstructor;

@Configuration
@RequiredArgsConstructor
@MapperScan(basePackages = "org.cloud.notes.mapper")
// 데이터 소스와 MyBatis 매퍼를 연결한다.
public class DatabaseConfig {

	private final ApplicationContext applicationContext;
	
	@Bean
	@ConfigurationProperties(prefix = "spring.datasource.hikari")
	public HikariConfig hikariConfig() {
		return new HikariConfig();
	}
	
	@Bean
	public DataSource dataSource(HikariConfig hikariConfig, @Value("${DB_USERNAME:}") String dbUsername) {
		// 연결 풀을 만들기 전에 앱 전용 계정 설정을 확인한다.
		if (dbUsername.isBlank()) {
			throw new IllegalStateException("DB_USERNAME을 설정하세요. Eclipse 실행 설정의 Environment를 확인하세요.");
		}
		hikariConfig.setUsername(dbUsername);
		return new HikariDataSource(hikariConfig);
	}
	
	// 매퍼 XML 위치와 DTO의 기본 패키지를 MyBatis에 알려 준다.
	@Bean
	public SqlSessionFactory sqlSessionFactory(DataSource dataSource) throws Exception {
		
		SqlSessionFactoryBean factoryBean = new SqlSessionFactoryBean();
		
		factoryBean.setDataSource(dataSource);
		factoryBean.setMapperLocations(applicationContext.getResources("classpath*:mapper/**/*.xml"));
		factoryBean.setTypeAliasesPackage("org.cloud.notes.dto");
		factoryBean.setConfiguration(mybatisConfig());
		
		return factoryBean.getObject();
	}
	
	@Bean
	@ConfigurationProperties(prefix = "mybatis.configuration")
	public org.apache.ibatis.session.Configuration mybatisConfig() {
		return new org.apache.ibatis.session.Configuration();
	}
	
}
