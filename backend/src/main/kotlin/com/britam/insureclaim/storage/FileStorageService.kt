package com.britam.insureclaim.storage

import org.springframework.web.multipart.MultipartFile
import java.io.InputStream

data class StoredFile(
	val storagePath: String,
	val originalFileName: String,
	val contentType: String,
	val sizeBytes: Long,
	val checksum: String,
)

/**
 * Storage for claim evidence and KYC images.
 *
 * The active implementation is the local filesystem by default, or an
 * S3-compatible MinIO bucket when `insureclaim.storage.minio-enabled=true`.
 * Both implementations return a relative object key from [store] so the same
 * database rows work regardless of where the bytes live.
 */
interface FileStorageService {

	fun store(file: MultipartFile, namespace: String, entityId: Long): StoredFile

	fun load(storagePath: String): ByteArray

	fun loadAsStream(storagePath: String): InputStream

	fun delete(storagePath: String)

	fun deleteForEntity(namespace: String, entityId: Long)
}
