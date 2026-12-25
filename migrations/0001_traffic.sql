PRAGMA foreign_keys = ON;
CREATE TABLE visits (
  session_id TEXT PRIMARY KEY, writer TEXT NOT NULL, seq INTEGER NOT NULL,
  consent TEXT NOT NULL CHECK(consent IN ('pending','accept','decline')),
  visitor_id TEXT, ip TEXT, city TEXT, region TEXT, country TEXT, network TEXT,
  browser TEXT, device TEXT, referrer TEXT, ref TEXT,
  start_ms INTEGER NOT NULL, last_ms INTEGER NOT NULL, end_ms INTEGER,
  CHECK(consent='accept' OR visitor_id IS NULL)
);
CREATE INDEX visits_time ON visits(start_ms DESC);
CREATE INDEX visits_open ON visits(last_ms) WHERE end_ms IS NULL;
CREATE TABLE tracks (
  session_id TEXT NOT NULL REFERENCES visits(session_id) ON DELETE CASCADE,
  ts INTEGER NOT NULL, anchor TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
  region TEXT NOT NULL, col INTEGER NOT NULL, row INTEGER NOT NULL,
  vx REAL NOT NULL, vy REAL NOT NULL, speed REAL NOT NULL, heading REAL,
  PRIMARY KEY(session_id,ts)
);
CREATE INDEX tracks_time ON tracks(ts);
CREATE TABLE events (
  session_id TEXT NOT NULL REFERENCES visits(session_id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, ordinal INTEGER NOT NULL,
  ts INTEGER NOT NULL, kind TEXT NOT NULL, section TEXT NOT NULL,
  duration_ms INTEGER, target TEXT,
  PRIMARY KEY(session_id,seq,ordinal)
);
CREATE INDEX event_timeline ON events(session_id,ts);
-- Summaries have no individual identifiers, IPs, or precise timestamps.
CREATE TABLE totals (
  day TEXT PRIMARY KEY, visits INTEGER NOT NULL DEFAULT 0,
  samples INTEGER NOT NULL DEFAULT 0, actions INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE heat (
  day TEXT NOT NULL, region TEXT NOT NULL, col INTEGER NOT NULL, row INTEGER NOT NULL,
  count INTEGER NOT NULL, PRIMARY KEY(region,day,col,row)
);
CREATE TABLE section_totals (
 day TEXT NOT NULL, section TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
 PRIMARY KEY(day,section,kind)
);
CREATE TRIGGER visit_count AFTER INSERT ON visits BEGIN
  INSERT INTO totals(day,visits) VALUES(date(NEW.start_ms/1000,'unixepoch'),1)
    ON CONFLICT(day) DO UPDATE SET visits=visits+1;
END;
CREATE TRIGGER track_count AFTER INSERT ON tracks BEGIN
  INSERT INTO totals(day,samples) VALUES(date(NEW.ts/1000,'unixepoch'),1)
    ON CONFLICT(day) DO UPDATE SET samples=samples+1;
  INSERT INTO heat VALUES(date(NEW.ts/1000,'unixepoch'),NEW.region,NEW.col,NEW.row,1)
    ON CONFLICT(region,day,col,row) DO UPDATE SET count=count+1;
END;
CREATE TRIGGER event_count AFTER INSERT ON events BEGIN
  INSERT INTO totals(day,actions) VALUES(date(NEW.ts/1000,'unixepoch'),1)
    ON CONFLICT(day) DO UPDATE SET actions=actions+1;
  INSERT INTO section_totals VALUES(date(NEW.ts/1000,'unixepoch'),NEW.section,NEW.kind,1,COALESCE(NEW.duration_ms,0))
    ON CONFLICT(day,section,kind) DO UPDATE SET count=count+1,duration_ms=duration_ms+COALESCE(NEW.duration_ms,0);
END;
