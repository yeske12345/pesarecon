CREATE OR REPLACE FUNCTION ujumu_assert_period_open(p_business_id uuid, p_date date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  locked_period text;
  locked_status text;
BEGIN
  IF p_business_id IS NULL OR p_date IS NULL THEN RETURN; END IF;
  locked_period := to_char(p_date, 'YYYY-MM');
  SELECT status INTO locked_status
  FROM month_end_closes
  WHERE business_id = p_business_id
    AND period = locked_period
  FOR SHARE;
  IF locked_status IN ('READY_FOR_FILING','APPROVED','CLOSED') THEN
    RAISE EXCEPTION 'Accounting period % is submitted for review or locked', locked_period
      USING ERRCODE = 'P0001', DETAIL = 'An authorised reviewer must request changes, or a workspace owner must reopen the period, before changing dated financial records.';
  END IF;
END;
$$;
