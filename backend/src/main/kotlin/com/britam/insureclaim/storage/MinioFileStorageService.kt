package com.britam.insureclaim.storage

import com.britam.insureclaim.common.BadRequestException
import com.britam.insureclaim.security.StorageProperties
import io.minio.BucketExistsArgs
import io.minio.GetObjectArgs
import io.minio.ListObjectsArgs
import io.minio.MakeBucketArgs
import io.minio.MinioClient
import io.minio.PutObjectArgs
import io.minio.RemoveObjectArgs
import io.minio.errors.ErrorResponseException
import org.slf4j.LoggerFactory
import org.springframework.web.multipart.MultipartFile
import java.io.ByteArrayInputStream
import java.io.InputStream

/**
 * MinIO/S3-compatible object storage.
 *
 * Object keys use the same `namespace/entityId/date/uuid.ext` layout as the
 * local backend, so switching storage backends does not change stored rows.
 * The bucket is created lazily on first use so the application can start while
 * object storage is unavailable.
 */
class MinioFileStorageService(
	properties: StorageProperties,
) : AbstractFileStorageService(properties) {

	private val log = LoggerFactory.getLogger(javaClass)

	private val bucket: String = properties.minioBucket

	private val client: MinioClient by lazy { buildClient() }

	@Volatile
	private var bucketReady = false

	override fun store(
		file: MultipartFile,
		namespace: String,
		entityId: Long,
	): StoredFile {
		validate(file)
		ensureBucket()

		val key = objectKey(namespace, entityId, file.originalFilename)
		val contentType = file.contentType ?: "application/octet-stream"
		val bytes = file.bytes
		val checksum = sha256(bytes)

		ByteArrayInputStream(bytes).use { input ->
			client.putObject(
				PutObjectArgs.builder()
					.bucket(bucket)
					.`object`(key)
					.stream(input, bytes.size.toLong(), -1)
					.contentType(contentType)
					.build(),
			)
		}

		log.debug("Stored {} in MinIO bucket {} as {} ({} bytes)", file.originalFilename, bucket, key, bytes.size)
		return StoredFile(
			storagePath = key,
			originalFileName = sanitiseFileName(file.originalFilename),
			contentType = contentType,
			sizeBytes = bytes.size.toLong(),
			checksum = checksum,
		)
	}

	override fun load(storagePath: String): ByteArray =
		try {
			client.getObject(
				GetObjectArgs.builder().bucket(bucket).`object`(storagePath).build(),
			).use { it.readAllBytes() }
		} catch (ex: ErrorResponseException) {
			throw translateMissingObject(ex, storagePath)
		}

	override fun loadAsStream(storagePath: String): InputStream =
		try {
			client.getObject(GetObjectArgs.builder().bucket(bucket).`object`(storagePath).build())
		} catch (ex: ErrorResponseException) {
			throw translateMissingObject(ex, storagePath)
		}

	override fun delete(storagePath: String) {
		try {
			client.removeObject(
				RemoveObjectArgs.builder().bucket(bucket).`object`(storagePath).build(),
			)
		} catch (ex: Exception) {
			log.warn("Could not delete MinIO object {}: {}", storagePath, ex.message)
		}
	}

	override fun deleteForEntity(namespace: String, entityId: Long) {
		try {
			val prefix = "$namespace/$entityId/"
			client.listObjects(
				ListObjectsArgs.builder().bucket(bucket).prefix(prefix).recursive(true).build(),
			).forEach { result ->
				client.removeObject(
					RemoveObjectArgs.builder()
						.bucket(bucket)
						.`object`(result.get().objectName())
						.build(),
				)
			}
		} catch (ex: Exception) {
			log.warn("Could not purge MinIO objects for {}/{}: {}", namespace, entityId, ex.message)
		}
	}

	private fun ensureBucket() {
		if (bucketReady) return
		synchronized(this) {
			if (bucketReady) return
			if (!client.bucketExists(BucketExistsArgs.builder().bucket(bucket).build())) {
				client.makeBucket(MakeBucketArgs.builder().bucket(bucket).build())
				log.info("Created MinIO bucket '{}'", bucket)
			}
			bucketReady = true
		}
	}

	private fun buildClient(): MinioClient {
		val endpoint = properties.minioEndpoint.trim().trimEnd('/')
		require(endpoint.isNotBlank()) { "MINIO_ENDPOINT must be configured when MINIO_ENABLED=true" }
		require(properties.minioAccessKey.isNotBlank()) { "MINIO_ACCESS_KEY must be configured when MINIO_ENABLED=true" }
		require(properties.minioSecretKey.isNotBlank()) { "MINIO_SECRET_KEY must be configured when MINIO_ENABLED=true" }

		val url = when {
			endpoint.startsWith("http://") || endpoint.startsWith("https://") -> endpoint
			properties.minioUseHttps -> "https://$endpoint"
			else -> "http://$endpoint"
		}

		return MinioClient.builder()
			.endpoint(url)
			.credentials(properties.minioAccessKey, properties.minioSecretKey)
			.build()
	}

	private fun translateMissingObject(ex: ErrorResponseException, storagePath: String): Exception =
		if (ex.errorResponse().code() == "NoSuchKey") {
			BadRequestException("Stored file is no longer available", "FILE_NOT_FOUND")
		} else {
			log.warn("Could not read MinIO object {}: {}", storagePath, ex.message)
			ex
		}
}
