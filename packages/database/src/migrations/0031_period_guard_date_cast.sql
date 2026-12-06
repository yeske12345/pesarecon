-- Cast timezone-normalised financial timestamps to a calendar date before calling the period guard.
CREATE OR REPLACE FUNCTION ujumu_check_close_row(p_table text, p_row jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  bid uuid;
  tx_id uuid;
  inv_id uuid;
  alloc_id uuid;
  tx_date timestamptz;
  inv_date date;
  business_tz text;
  from_date date;
  period_end_date date;
  period_date date;
BEGIN
  bid := NULLIF(p_row->>'business_id', '')::uuid;
  IF p_table IN ('transactions','invoices','expenses','bank_statement_entries','etims_records','accountant_evidence_reviews','close_period_tasks','monthly_budgets','payment_promises') THEN
    IF p_table = 'transactions' THEN
      IF NULLIF(p_row->>'transaction_at','') IS NOT NULL THEN
        SELECT timezone INTO business_tz FROM businesses WHERE id=bid;
        PERFORM ujumu_assert_period_open(bid, ((p_row->>'transaction_at')::timestamptz AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'))::date);
      END IF;
    ELSIF p_table = 'invoices' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'issue_date','')::date);
    ELSIF p_table = 'expenses' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'expense_date','')::date);
    ELSIF p_table = 'bank_statement_entries' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'transaction_date','')::date);
    ELSIF p_table = 'etims_records' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'invoice_date','')::date);
    ELSIF p_table = 'payment_promises' THEN
      PERFORM ujumu_assert_period_open(bid, NULLIF(p_row->>'promised_date','')::date);
    ELSE
      period_date := to_date(p_row->>'period' || '-01','YYYY-MM-DD');
      PERFORM ujumu_assert_period_open(bid, period_date);
    END IF;
  ELSIF p_table = 'accountant_import_batches' THEN
    IF p_row->>'status' = 'COMPLETED' THEN
      from_date := NULLIF(p_row->>'period_start','')::date;
      period_end_date := NULLIF(p_row->>'period_end','')::date;
      IF from_date IS NOT NULL THEN
        period_date := date_trunc('month', from_date)::date;
        WHILE period_date <= COALESCE(period_end_date, from_date) LOOP
          PERFORM ujumu_assert_period_open(bid, period_date);
          period_date := (period_date + interval '1 month')::date;
        END LOOP;
      END IF;
    END IF;
  ELSIF p_table = 'expense_attachments' THEN
    SELECT expense_date INTO inv_date FROM expenses
      WHERE business_id=bid AND id=NULLIF(p_row->>'expense_id','')::uuid;
    PERFORM ujumu_assert_period_open(bid, inv_date);
  ELSIF p_table = 'accountant_import_rows' THEN
    SELECT period_start,period_end INTO from_date,period_end_date
      FROM accountant_import_batches
      WHERE business_id=bid AND id=NULLIF(p_row->>'batch_id','')::uuid;
    IF from_date IS NOT NULL THEN
      period_date := date_trunc('month', from_date)::date;
      WHILE period_date <= COALESCE(period_end_date, from_date) LOOP
        PERFORM ujumu_assert_period_open(bid, period_date);
        period_date := (period_date + interval '1 month')::date;
      END LOOP;
    END IF;
  ELSIF p_table = 'allocations' THEN
    tx_id := NULLIF(p_row->>'transaction_id','')::uuid;
    inv_id := NULLIF(p_row->>'invoice_id','')::uuid;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, (tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'))::date);
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  ELSIF p_table = 'allocation_reversals' THEN
    alloc_id := NULLIF(p_row->>'allocation_id','')::uuid;
    SELECT transaction_id, invoice_id INTO tx_id,inv_id
      FROM allocations WHERE business_id=bid AND id=alloc_id;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, (tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'))::date);
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  ELSIF p_table = 'exceptions' THEN
    tx_id := NULLIF(p_row->>'transaction_id','')::uuid;
    inv_id := NULLIF(p_row->>'invoice_id','')::uuid;
    IF tx_id IS NOT NULL THEN
      SELECT t.transaction_at, b.timezone INTO tx_date,business_tz
      FROM transactions t JOIN businesses b ON b.id=t.business_id
      WHERE t.business_id=bid AND t.id=tx_id;
      IF tx_date IS NOT NULL THEN
        PERFORM ujumu_assert_period_open(bid, (tx_date AT TIME ZONE COALESCE(business_tz,'Africa/Nairobi'))::date);
      END IF;
    END IF;
    IF inv_id IS NOT NULL THEN
      SELECT issue_date INTO inv_date FROM invoices WHERE business_id=bid AND id=inv_id;
      PERFORM ujumu_assert_period_open(bid, inv_date);
    END IF;
  END IF;
END;
$$;
