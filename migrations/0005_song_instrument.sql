ALTER TABLE posts
ADD COLUMN instrument TEXT NOT NULL DEFAULT 'guitar'
CHECK (instrument IN ('guitar', 'ukulele'));

UPDATE posts
SET instrument = 'ukulele'
WHERE lower(tuning) LIKE '%ukulele%';
