package com.britam.insureclaim.storage

import com.britam.insureclaim.common.BadRequestException
import com.britam.insureclaim.security.StorageProperties
import org.springframework.web.multipart.MultipartFile
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.LocalDate
import java.util.UUID

/**
 * Validation, naming and checksum rules shared by every storage backend so the
 * local filesystem and MinIO accept exactly the same uploads.
 */
abstract class AbstractFileStorageService(
	protected val properties: StorageProperties,
) : FileStorageService {

	protected fun validate(file: MultipartFile) {
		if (file.isEmpty) {
			throw BadRequestException("Uploaded file is empty", "EMPTY_FILE")
		}
		if (file.size > properties.maxFileSizeBytes) {
			throw BadRequestException(
				"File is larger than the ${properties.maxFileSizeBytes / (1024 * 1024)} MB limit",
				"FILE_TOO_LARGE",
			)
		}
		val contentType = file.contentType?.lowercase()
		if (contentType == null || !properties.allowedContentTypes.contains(contentType)) {
			throw BadRequestException(
				"Unsupported file type '${file.contentType}'. Allowed: ${properties.allowedContentTypes.joinToString()}",
				"UNSUPPORTED_FILE_TYPE",
			)
		}
	}

	protected fun objectKey(namespace: String, entityId: Long, originalFileName: String?): String =
		"$namespace/$entityId/${LocalDate.now()}/${UUID.randomUUID()}${extensionOf(originalFileName)}"

	protected fun extensionOf(fileName: String?): String {
		if (fileName.isNullOrBlank()) return ""
		val dot = fileName.lastIndexOf('.')
		if (dot < 0 || dot == fileName.length - 1) return ""
		val ext = fileName.substring(dot + 1).lowercase()
		return if (ext.matches(Regex("^[a-z0-9]{1,8}$"))) ".$ext" else ""
	}

	protected fun sanitiseFileName(fileName: String?): String {
		if (fileName.isNullOrBlank()) return "upload"
		val cleaned = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").take(180)
		return cleaned.ifBlank { "upload" }
	}

	protected fun sha256(bytes: ByteArray): String {
		val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
		return digest.joinToString("") { "%02x".format(it) }
	}

	protected fun sha256(path: Path): String {
		val digest = MessageDigest.getInstance("SHA-256")
		Files.newInputStream(path).use { input ->
			val buffer = ByteArray(8192)
			while (true) {
				val read = input.read(buffer)
				if (read <= 0) break
				digest.update(buffer, 0, read)
			}
		}
		return digest.digest().joinToString("") { "%02x".format(it) }
	}
}
