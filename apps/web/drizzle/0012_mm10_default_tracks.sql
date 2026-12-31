-- Seed only untouched mouse defaults created before mm10 had starting tracks.
-- Keep the compact JSON text for the same byte count as entryBytes in the app.
INSERT INTO collection_tracks (collection_id, entry, bytes)
SELECT c.id, starter.entry::jsonb, octet_length(starter.entry)
FROM collections AS c
CROSS JOIN (
  VALUES
    (1, '{"type":"gene","base":{"title":"GENCODE M25 basic","display":"merged","height":12,"color":"#4b9560"},"config":{"url":"https://users.wenglab.org/niship/gencodefiles/mouse.gencode.vM25.basic.annotation.bb","tagColors":[{"tag":"MANE_Select","color":"#000000"}],"highlightColor":"#000000","rowHeight":12}}'),
    (2, '{"type":"ccre-bigbed","base":{"title":"Mouse cCREs","display":"dense","height":12,"color":"#4b9560"},"config":{"url":"https://downloads.wenglab.org/mm10-cCREs.DCC.bigBed","rowHeight":12}}')
) AS starter(ordinal, entry)
WHERE c.assembly = 'mm10'
  AND c.starts_sessions
  AND c.deleted_at IS NULL
  AND c.created_at = c.updated_at
  AND NOT EXISTS (SELECT 1 FROM collection_tracks AS t WHERE t.collection_id = c.id)
ORDER BY c.id, starter.ordinal;
