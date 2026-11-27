CREATE TABLE IF NOT EXISTS user_preferences (
  user_id INT UNSIGNED PRIMARY KEY,
  theme ENUM('light','dark') NOT NULL,
  preferred_site_id INT UNSIGNED NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (preferred_site_id) REFERENCES sites(id) ON DELETE SET NULL
) ENGINE=InnoDB;
