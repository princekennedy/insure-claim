package com.britam.insureclaim

import kotlin.test.Test
import kotlin.test.assertEquals
import org.flywaydb.core.Flyway
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.datasource.init.ScriptUtils
import java.sql.DriverManager

class MigrationDiscoveryTest {

	@Test
	fun `migration versions resolve without conflicts`() {
		val flyway = Flyway.configure()
			.dataSource("jdbc:h2:mem:migration-discovery", "sa", "")
			.locations("classpath:db/migration")
			.load()

		val migrations = flyway.info().all()
		assertEquals("feedback dimensions", migrations.single { it.version?.version == "10" }.description)
		assertEquals("kyc review assignment", migrations.single { it.version?.version == "16" }.description)
		assertEquals("password reset otp audit columns", migrations.single { it.version?.version == "21" }.description)
	}

	@Test
	fun `password reset otp migration adds audit columns without losing existing records`() {
		DriverManager.getConnection("jdbc:h2:mem:otp-audit-migration;MODE=PostgreSQL", "sa", "").use { connection ->
			connection.createStatement().use { statement ->
				statement.execute("CREATE DOMAIN TIMESTAMPTZ AS TIMESTAMP WITH TIME ZONE")
				statement.execute("CREATE TABLE users (id BIGINT PRIMARY KEY)")
				statement.execute("INSERT INTO users VALUES (1)")
			}
			val url = "jdbc:h2:mem:otp-audit-migration;MODE=PostgreSQL"
			Flyway.configure().dataSource(url, "sa", "").baselineOnMigrate(true).baselineVersion("19")
				.target("20").locations("classpath:db/migration").load().migrate()
			connection.createStatement().use { statement ->
				statement.execute("INSERT INTO password_reset_otps (user_id, email, otp_hash, expires_at) VALUES (1, 'user@example.com', 'hash', CURRENT_TIMESTAMP)")
			}
			Flyway.configure().dataSource(url, "sa", "").locations("classpath:db/migration").load().migrate()
			connection.createStatement().use { statement ->
				statement.executeQuery("SELECT created_by, updated_by FROM password_reset_otps").use { rows ->
					check(rows.next())
					assertEquals(null, rows.getObject(1))
					assertEquals(null, rows.getObject(2))
				}
				statement.execute("UPDATE password_reset_otps SET created_by = 1, updated_by = 1")
				statement.executeQuery("SELECT created_by, updated_by FROM password_reset_otps").use { rows ->
					check(rows.next())
					assertEquals(1L, rows.getLong(1))
					assertEquals(1L, rows.getLong(2))
				}
			}
		}
	}

	@Test
	fun `kyc assignment migration preserves records and clears deleted reviewers`() {
		DriverManager.getConnection("jdbc:h2:mem:kyc-assignment-migration;DB_CLOSE_DELAY=-1", "sa", "").use { connection ->
			connection.createStatement().use { statement ->
				statement.execute("CREATE TABLE users (id BIGINT PRIMARY KEY)")
				statement.execute("CREATE TABLE kyc_verifications (id BIGINT PRIMARY KEY)")
				statement.execute("INSERT INTO users VALUES (1)")
				statement.execute("INSERT INTO kyc_verifications VALUES (10)")
			}
			ScriptUtils.executeSqlScript(connection, ClassPathResource("db/migration/V16__kyc_review_assignment.sql"))
			connection.createStatement().use { statement ->
				statement.execute("UPDATE kyc_verifications SET review_assignee_id = 1 WHERE id = 10")
				statement.execute("DELETE FROM users WHERE id = 1")
				statement.executeQuery("SELECT review_assignee_id FROM kyc_verifications WHERE id = 10").use { rows ->
					rows.next()
					assertEquals(null, rows.getObject(1))
				}
			}
		}
	}

	@Test
	fun `requeue only identifiable unreviewed automatic KYC rejections`() {
		DriverManager.getConnection("jdbc:h2:mem:kyc-migration;DB_CLOSE_DELAY=-1", "sa", "").use { connection ->
			connection.createStatement().use { statement ->
				statement.execute("""
					CREATE TABLE kyc_verifications (
						id INT PRIMARY KEY, status VARCHAR(24), verified_by BIGINT, verified_at TIMESTAMP,
						resubmission_allowed BOOLEAN, confidence_score DECIMAL(5, 4),
						failure_reason VARCHAR(255), updated_at TIMESTAMP
					)
				""".trimIndent())
				statement.execute("""
					INSERT INTO kyc_verifications VALUES
					(1, 'REJECTED', NULL, NULL, TRUE, 0, 'The passport number is not a valid format', CURRENT_TIMESTAMP),
					(2, 'REJECTED', 7, CURRENT_TIMESTAMP, TRUE, 0, 'The passport number is not a valid format', CURRENT_TIMESTAMP),
					(3, 'REJECTED', NULL, CURRENT_TIMESTAMP, TRUE, 0, 'The passport number is not a valid format', CURRENT_TIMESTAMP),
					(4, 'REJECTED', NULL, NULL, TRUE, 0, 'Other rejection', CURRENT_TIMESTAMP),
					(5, 'PENDING', NULL, NULL, FALSE, 0, 'The passport number is not a valid format', CURRENT_TIMESTAMP)
				""".trimIndent())
			}
			ScriptUtils.executeSqlScript(
				connection,
				ClassPathResource("db/migration/V15__requeue_automatically_rejected_kyc.sql"),
			)
			connection.createStatement().use { statement ->
				statement.executeQuery("SELECT status, resubmission_allowed FROM kyc_verifications ORDER BY id").use { rows ->
					val results = mutableListOf<Pair<String, Boolean>>()
					while (rows.next()) results.add(rows.getString(1) to rows.getBoolean(2))
					assertEquals(
						listOf("PENDING" to false, "REJECTED" to true, "REJECTED" to true, "REJECTED" to true, "PENDING" to false),
						results,
					)
				}
			}
		}
	}
}
