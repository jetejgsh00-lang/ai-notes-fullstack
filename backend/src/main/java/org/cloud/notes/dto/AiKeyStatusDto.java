package org.cloud.notes.dto;

public record AiKeyStatusDto(
		String provider,
		boolean registered
) {}
