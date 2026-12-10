package com.britam.insureclaim.garage

import java.sql.DriverManager
import kotlin.test.Test
import kotlin.test.assertEquals
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.datasource.init.ScriptUtils

class GarageRegionMigrationTest {
	@Test
	fun `migration backfills known cities and hides only obsolete seeded garages`() {
		DriverManager.getConnection("jdbc:h2:mem:garage-region-migration;MODE=PostgreSQL", "sa", "").use { connection ->
			connection.createStatement().use { statement ->
				statement.execute("CREATE TABLE garages (code VARCHAR(24), city VARCHAR(80), active BOOLEAN)")
				statement.execute("INSERT INTO garages VALUES ('A', ' MZUZU ', TRUE), ('B', 'Lilongwe', TRUE), ('C', 'Blantyre', TRUE), ('D', 'Zomba', TRUE), ('E', 'Unknown', TRUE), ('GAR-COL-01', 'Colombo', TRUE), ('GAR-COL-02', 'Lilongwe', TRUE)")
			}
			ScriptUtils.executeSqlScript(connection, ClassPathResource("db/migration/V19__garage_regions.sql"))
			connection.createStatement().use { statement ->
				statement.executeQuery("SELECT code, region, active FROM garages ORDER BY code").use { rows ->
					val results = mutableMapOf<String, Pair<String?, Boolean>>()
					while (rows.next()) results[rows.getString(1)] = rows.getString(2) to rows.getBoolean(3)
					assertEquals("NORTH" to true, results["A"])
					assertEquals("CENTRAL" to true, results["B"])
					assertEquals("SOUTHERN" to true, results["C"])
					assertEquals("SOUTHERN" to true, results["D"])
					assertEquals(null to true, results["E"])
					assertEquals(null to false, results["GAR-COL-01"])
					assertEquals("CENTRAL" to true, results["GAR-COL-02"])
				}
			}
		}
	}
}
