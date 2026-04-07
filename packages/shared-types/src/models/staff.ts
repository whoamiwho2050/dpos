// ---------------------------------------------------------------------------
// Staff Models
// Source: schema.js — shifts, cash_movements, schedules, clock_events,
//         user_activity, availability
// ---------------------------------------------------------------------------

export interface Shift {
  id: number;
  user_id: number;
  opened_at: string;
  closed_at: string | null;
  opening_float: number;
  closing_cash: number | null;
  expected_cash: number | null;
  cash_difference: number | null;
  status: string;
  notes: string | null;
}

export interface CashMovement {
  id: number;
  shift_id: number;
  /** 'pay_in', 'pay_out', etc. */
  type: string;
  amount: number;
  reason: string | null;
  user_id: number;
  created_at: string;
}

export interface Schedule {
  id: number;
  user_id: number;
  shift_date: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  role: string | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface ClockEvent {
  id: number;
  user_id: number;
  /** 'clock_in', 'clock_out', 'break_start', 'break_end' */
  event_type: string;
  timestamp: string;
}

export interface UserActivity {
  id: number;
  user_id: number | null;
  action: string | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface Availability {
  id: number;
  user_id: number;
  /** 0=Sun, 1=Mon, ..., 6=Sat */
  day_of_week: number;
  available_from: string | null;
  available_to: string | null;
  is_available: boolean;
}
