-- Enforce bank statement period and movement direction at the database boundary.
CREATE OR REPLACE FUNCTION ujumu_guard_bank_reconciliation_match_period()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  bid uuid;
  period_value text;
  entry_date date;
  entry_debit bigint;
  entry_credit bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    bid := OLD.business_id;
    period_value := OLD.period;
  ELSE
    bid := NEW.business_id;
    period_value := NEW.period;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.business_id IS DISTINCT FROM OLD.business_id
    OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
    OR NEW.period IS DISTINCT FROM OLD.period
    OR NEW.bank_entry_id IS DISTINCT FROM OLD.bank_entry_id
    OR NEW.target_type IS DISTINCT FROM OLD.target_type
    OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
    OR NEW.expense_id IS DISTINCT FROM OLD.expense_id
  ) THEN
    RAISE EXCEPTION 'Bank reconciliation match identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  PERFORM ujumu_assert_period_open(bid, to_date(period_value || '-01', 'YYYY-MM-DD'));

  IF TG_OP <> 'DELETE' THEN
    SELECT transaction_date,debit_minor,credit_minor
      INTO entry_date,entry_debit,entry_credit
      FROM bank_statement_entries
      WHERE business_id=NEW.business_id AND id=NEW.bank_entry_id;
    IF entry_date IS NULL OR to_char(entry_date,'YYYY-MM') <> NEW.period THEN
      RAISE EXCEPTION 'Bank reconciliation match period must equal the statement entry period'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.target_type='INVOICE' AND NOT (entry_credit > 0 AND entry_debit = 0) THEN
      RAISE EXCEPTION 'Only a bank credit can be linked to an invoice'
        USING ERRCODE = '23514';
    ELSIF NEW.target_type='EXPENSE' AND NOT (entry_debit > 0 AND entry_credit = 0) THEN
      RAISE EXCEPTION 'Only a bank debit can be linked to an expense'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
