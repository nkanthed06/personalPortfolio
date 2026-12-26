-- Visitors are listed as User 1, User 2 and so on. IP addresses are not stored.
ALTER TABLE visits DROP COLUMN ip;
ALTER TABLE visits ADD COLUMN user_no INTEGER;
CREATE INDEX visits_visitor ON visits(visitor_id) WHERE visitor_id IS NOT NULL;
CREATE INDEX visits_user ON visits(user_no);
-- Numbers only go up, so one is never reused after old visits expire.
CREATE TABLE user_counter (id INTEGER PRIMARY KEY CHECK(id=1), last INTEGER NOT NULL);
UPDATE visits SET user_no=(
  SELECT count(*) FROM visits older
  WHERE older.start_ms<visits.start_ms
    OR (older.start_ms=visits.start_ms AND older.session_id<=visits.session_id)
);
INSERT INTO user_counter SELECT 1,COALESCE(max(user_no),0) FROM visits;
-- A visit saved without a number gets the next one.
CREATE TRIGGER number_new_visit AFTER INSERT ON visits WHEN NEW.user_no IS NULL BEGIN
  UPDATE user_counter SET last=last+1 WHERE id=1;
  UPDATE visits SET user_no=(SELECT last FROM user_counter WHERE id=1) WHERE session_id=NEW.session_id;
END;
CREATE TRIGGER number_unlinked_visit AFTER UPDATE OF user_no ON visits WHEN NEW.user_no IS NULL BEGIN
  UPDATE user_counter SET last=last+1 WHERE id=1;
  UPDATE visits SET user_no=(SELECT last FROM user_counter WHERE id=1) WHERE session_id=NEW.session_id;
END;
