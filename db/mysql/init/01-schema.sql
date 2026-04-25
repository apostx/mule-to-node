CREATE DATABASE IF NOT EXISTS orders_db;
USE orders_db;

CREATE TABLE IF NOT EXISTS orders (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  product     VARCHAR(255) NOT NULL,
  amount      DECIMAL(10, 2) NOT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_customer (customer_id)
);

INSERT INTO orders (customer_id, product, amount) VALUES
  (1, 'Laptop',   1299.99),
  (1, 'Mouse',      25.50),
  (2, 'Keyboard',   89.00),
  (3, 'Monitor',   349.99);

GRANT ALL PRIVILEGES ON orders_db.* TO 'appuser'@'%';
FLUSH PRIVILEGES;
