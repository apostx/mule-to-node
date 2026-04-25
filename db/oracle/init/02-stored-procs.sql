ALTER SESSION SET CONTAINER = XEPDB1;

CREATE OR REPLACE PROCEDURE appuser.sp_get_customer (
  p_id     IN  NUMBER,
  p_cursor OUT SYS_REFCURSOR
) AS
BEGIN
  OPEN p_cursor FOR
    SELECT id,
           first_name,
           last_name,
           email,
           TO_CHAR(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at
      FROM appuser.customers
     WHERE id = p_id;
END;
/

CREATE OR REPLACE PROCEDURE appuser.sp_create_customer (
  p_first  IN  VARCHAR2,
  p_last   IN  VARCHAR2,
  p_email  IN  VARCHAR2,
  p_new_id OUT NUMBER
) AS
BEGIN
  INSERT INTO appuser.customers (first_name, last_name, email)
  VALUES (p_first, p_last, p_email)
  RETURNING id INTO p_new_id;
  COMMIT;
END;
/
