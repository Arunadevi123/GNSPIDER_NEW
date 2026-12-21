-- Store all repeatable milestone and risk rows submitted from the Project Creation form.
USE gns_hrms;

ALTER TABLE projects
  MODIFY COLUMN milestones TEXT DEFAULT NULL,
  MODIFY COLUMN risks TEXT DEFAULT NULL;
