-- ChordCode SQLite Workspace Schema Reference
SELECT p.name, count(t.id) AS total_tasks
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id;