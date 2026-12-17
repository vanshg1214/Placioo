-- ---------------------------------------------------------------------------
-- Sharing: public product links, embeds and the optional catalogue.
--
-- The website builder is gone; a project's publication is now a snapshot of
-- its shared products (served at /p/<address>/<product>, embedded on other
-- websites, and optionally listed on a simple catalogue page). The tables,
-- the public function and the takedown rules from migrations 5 and 6 are reused
-- unchanged. What is new: each product also gets an iPhone/iPad AR file (USDZ),
-- so an AR button on any website opens Quick Look in one tap.
-- ---------------------------------------------------------------------------

update storage.buckets
set allowed_mime_types = array['model/gltf-binary', 'model/vnd.usdz+zip', 'image/webp', 'image/png', 'image/jpeg']
where id = 'published';
