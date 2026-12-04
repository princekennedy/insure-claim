package com.britam.insureclaim.storage

import com.britam.insureclaim.common.BadRequestException
import com.britam.insureclaim.security.StorageProperties
import org.slf4j.LoggerFactory
import org.springframework.web.multipart.MultipartFile
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.StandardCopyOption

/**
 * Local filesystem storage for claim evidence and KYC images.
 *
 * Paths are namespaced by date and entity id and the stored name is always
 * generated, so a hostile file name can never escape the upload root or
 * overwrite an existing file.
 */
class LocalFileStorageService(
	properties: StorageProperties,
) : AbstractFileStorageService(properties) {

	private val log = LoggerFactory.getLogger(javaClass)

	private val root: Path by lazy {
		val path = Paths.get(properties.uploadDir).toAbsolutePath().normalize()
		Files.createDirectories(path)
		path
	}

	override fun store(
		file: MultipartFile,
		namespace: String,
		entityId: Long,
	): StoredFile {
		validate(file)
		val key = objectKey(namespace, entityId, file.originalFilename)
		val target = resolveSafely(key)
		Files.createDirectories(target.parent)

		file.inputStream.use { input ->
			Files.copy(input, target, StandardCopyOption.REPLACE_EXISTING)
		}
		val size = Files.size(target)
		val checksum = sha256(target)

		log.debug("Stored {} for {}/{} ({} bytes)", file.originalFilename, namespace, entityId, size)
		return StoredFile(
			storagePath = key,
			originalFileName = sanitiseFileName(file.originalFilename),
			contentType = file.contentType ?: "application/octet-stream",
			sizeBytes = size,
			checksum = checksum,
		)
	}

	override fun load(storagePath: String): ByteArray {
		val resolved = resolveSafely(storagePath)
		if (!Files.exists(resolved)) {
			throw BadRequestException("Stored file is no longer available", "FILE_NOT_FOUND")
		}
		return Files.readAllBytes(resolved)
	}

	override fun loadAsStream(storagePath: String): InputStream {
		val resolved = resolveSafely(storagePath)
		if (!Files.exists(resolved)) {
			throw BadRequestException("Stored file is no longer available", "FILE_NOT_FOUND")
		}
		return Files.newInputStream(resolved)
	}

	override fun delete(storagePath: String) {
		try {
			Files.deleteIfExists(resolveSafely(storagePath))
		} catch (ex: Exception) {
			// Orphaned files are cleaned up by the scheduled maintenance task.
			log.warn("Could not delete stored file {}: {}", storagePath, ex.message)
		}
	}

	override fun deleteForEntity(namespace: String, entityId: Long) {
		try {
			val directory = root.resolve(namespace).resolve(entityId.toString())
			if (Files.exists(directory)) {
				Files.walk(directory).use { stream ->
					stream.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
				}
			}
		} catch (ex: Exception) {
			log.warn("Could not purge {} for entity {}: {}", namespace, entityId, ex.message)
		}
	}

	private fun resolveSafely(storagePath: String): Path {
		val resolved = root.resolve(storagePath).normalize()
		if (!resolved.startsWith(root)) {
			throw BadRequestException("Invalid storage reference", "INVALID_STORAGE_PATH")
		}
		return resolved
	}
}
