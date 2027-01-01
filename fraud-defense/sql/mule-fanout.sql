-- Money-mule fan-out query (Neon, run under row-level security as the Valmora app role).
-- Finds accounts that received money from many different senders inside a short window — the shape of a mule or
-- wallet collecting a takeover's fan-out. RLS keeps this query to the caller's own tenant; it reads synthetic
-- transfers only. Mirrors fraud-defense/src/mule-query.ts.
--
-- Parameters: :window_minutes (e.g. 10), :min_senders (e.g. 2).

WITH pairs AS (
  SELECT
    t."to"        AS receiver,
    t.account     AS sender,
    t.ts,
    t.amount_pkr
  FROM transfers t
  WHERE t.synthetic = true
),
windowed AS (
  -- for each transfer, count the DISTINCT senders paying the same receiver within the trailing window
  SELECT
    a.receiver,
    a.ts,
    COUNT(DISTINCT b.sender) AS senders_in_window
  FROM pairs a
  JOIN pairs b
    ON b.receiver = a.receiver
   AND b.ts BETWEEN a.ts - make_interval(mins => :window_minutes) AND a.ts
  GROUP BY a.receiver, a.ts
)
SELECT
  p.receiver                       AS account,
  MAX(w.senders_in_window)         AS senders,
  COUNT(*)                         AS transfers,
  SUM(p.amount_pkr)                AS total_pkr
FROM pairs p
JOIN windowed w ON w.receiver = p.receiver
GROUP BY p.receiver
HAVING MAX(w.senders_in_window) >= :min_senders
ORDER BY senders DESC, total_pkr DESC;
