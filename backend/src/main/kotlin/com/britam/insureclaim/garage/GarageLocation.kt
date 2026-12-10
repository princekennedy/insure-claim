package com.britam.insureclaim.garage

enum class GarageRegion {
	NORTH, CENTRAL, SOUTHERN
}

data class GarageCity(val name: String, val region: GarageRegion)

object GarageLocations {
	val cities = listOf(
		GarageCity("Blantyre", GarageRegion.SOUTHERN),
		GarageCity("Lilongwe", GarageRegion.CENTRAL),
		GarageCity("Mzuzu", GarageRegion.NORTH),
		GarageCity("Zomba", GarageRegion.SOUTHERN),
	)

	fun findCity(name: String): GarageCity? =
		cities.find { it.name.equals(name.trim(), ignoreCase = true) }
}
