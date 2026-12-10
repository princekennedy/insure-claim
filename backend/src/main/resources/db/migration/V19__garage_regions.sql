ALTER TABLE garages ADD COLUMN region VARCHAR(16);

UPDATE garages
SET region = CASE LOWER(TRIM(city))
    WHEN 'mzuzu' THEN 'NORTH'
    WHEN 'lilongwe' THEN 'CENTRAL'
    WHEN 'blantyre' THEN 'SOUTHERN'
    WHEN 'zomba' THEN 'SOUTHERN'
    ELSE NULL
END;

UPDATE garages
SET active = FALSE
WHERE (code, LOWER(TRIM(city))) IN (
    ('GAR-COL-01', 'colombo'),
    ('GAR-COL-02', 'colombo'),
    ('GAR-COL-03', 'colombo'),
    ('GAR-KTM-01', 'kandy'),
    ('GAR-GAL-01', 'galle'),
    ('GAR-JAF-01', 'jaffna'),
    ('GAR-NEG-01', 'negombo'),
    ('GAR-KUR-01', 'kurunegala')
);

ALTER TABLE garages ADD CONSTRAINT chk_garage_region
    CHECK (region IS NULL OR region IN ('NORTH', 'CENTRAL', 'SOUTHERN'));
