package com.britam.insureclaim.config

import com.britam.insureclaim.security.StorageProperties
import com.britam.insureclaim.storage.FileStorageService
import com.britam.insureclaim.storage.LocalFileStorageService
import com.britam.insureclaim.storage.MinioFileStorageService
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration
class StorageConfiguration {

	@Bean
	fun fileStorageService(properties: StorageProperties): FileStorageService =
		if (properties.minioEnabled) {
			MinioFileStorageService(properties)
		} else {
			LocalFileStorageService(properties)
		}
}
